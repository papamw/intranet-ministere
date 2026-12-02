import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../../core/audit/audit.service.js';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import type { ApplicationsApp } from '../../generated/prisma/client.js';
import { DomainsService } from './domains.service.js';

export interface Actor {
  id: string;
  /** Droit `applications.manage` (administrateur). */
  manage: boolean;
}
export interface Meta {
  ip?: string;
}

const today = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

interface AppInput {
  name: string;
  abbreviation: string;
  domainId: string;
  description: string;
  service: string;
  url: string;
  guideUrl?: string | null;
  status?: string;
  sortOrder?: number;
  visible?: boolean;
}

/** Fiches d'applications DSSI (EF-50 à EF-54). */
@Injectable()
export class ApplicationsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(DomainsService) private readonly domains: DomainsService,
  ) {}

  private view(a: ApplicationsApp, clicks?: number) {
    return {
      id: a.id,
      name: a.name,
      abbreviation: a.abbreviation,
      domainId: a.domainId,
      description: a.description,
      service: a.service,
      status: a.status,
      guideUrl: a.guideUrl,
      sortOrder: a.sortOrder,
      visible: a.visible,
      // L'adresse d'accès ne sort que pour l'administrateur : les agents passent par `/open`, qui compte le clic.
      ...(clicks !== undefined ? { url: a.url, clicks } : {}),
    };
  }

  private async clicksOf(ids: string[]) {
    const rows = await this.prisma.applicationsUsage.groupBy({
      by: ['appId'],
      where: { appId: { in: ids } },
      _sum: { count: true },
    });
    return new Map(rows.map((r) => [r.appId, r._sum.count ?? 0]));
  }

  async list(actor: Actor, domain?: string) {
    const apps = await this.prisma.applicationsApp.findMany({
      where: {
        ...(actor.manage ? {} : { visible: true }),
        ...(domain ? { domainId: domain } : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    const clicks = actor.manage ? await this.clicksOf(apps.map((a) => a.id)) : undefined;
    return { items: apps.map((a) => this.view(a, clicks ? (clicks.get(a.id) ?? 0) : undefined)) };
  }

  private async load(id: string, actor: Actor) {
    const app = await this.prisma.applicationsApp.findUnique({ where: { id } });
    if (!app || (!app.visible && !actor.manage))
      throw new NotFoundException('Application introuvable.');
    return app;
  }

  private record(
    action: string,
    actor: Actor,
    meta: Meta,
    id: string,
    details: Record<string, unknown>,
  ) {
    return this.audit.record({
      action: `applications.${action}`,
      userId: actor.id,
      ipAddress: meta.ip,
      objectType: 'application',
      objectId: id,
      details,
    });
  }

  private async assertDomain(id: string) {
    if (!(await this.domains.find(id))) throw new BadRequestException('Domaine inconnu.');
  }

  async create(input: AppInput, actor: Actor, meta: Meta) {
    await this.assertDomain(input.domainId);
    try {
      const created = await this.prisma.applicationsApp.create({
        data: { ...input, guideUrl: input.guideUrl ?? null },
      });
      await this.record('created', actor, meta, created.id, { name: created.name });
      return this.view(created, 0);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new ConflictException('Une application porte déjà ce nom.');
      throw e;
    }
  }

  async update(id: string, input: Partial<AppInput>, actor: Actor, meta: Meta) {
    await this.load(id, actor);
    if (input.domainId) await this.assertDomain(input.domainId);
    try {
      const updated = await this.prisma.applicationsApp.update({ where: { id }, data: input });
      await this.record('updated', actor, meta, id, {
        name: updated.name,
        fields: Object.keys(input),
      });
      return this.view(updated, (await this.clicksOf([id])).get(id) ?? 0);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new ConflictException('Une application porte déjà ce nom.');
      throw e;
    }
  }

  /**
   * Adresse à ouvrir (EF-51). Le serveur compte le clic puis redirige : le compteur ne dépend pas du navigateur.
   * Une application en maintenance ne s'ouvre pas, même si l'adresse est devinée (EF-53).
   */
  async open(id: string, actor: Actor): Promise<string> {
    const app = await this.load(id, { ...actor, manage: false });
    if (app.status === 'maintenance')
      throw new ForbiddenException('Cette application est en maintenance.');
    await this.prisma.applicationsUsage.upsert({
      where: { appId_day: { appId: app.id, day: today() } },
      create: { appId: app.id, day: today(), count: 1 },
      update: { count: { increment: 1 } },
    });
    return app.url;
  }
}
