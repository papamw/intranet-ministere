import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuditService } from '../../core/audit/audit.service.js';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { FilesService, type StoredFileView } from '../../core/files/files.service.js';
import { NotificationService } from '../../core/notifications/notification.service.js';
import { matchIds } from '../../core/search/text-match.js';
import type { StatisticsPublication } from '../../generated/prisma/client.js';
import type { Kind } from './schemas.js';

const OWNER = 'statistics';
export const MANAGE = 'statistics.manage';

/** Qui appelle. Un visiteur (AD-11) n'a pas d'identifiant. */
export interface Actor {
  id: string | null;
  permissions: string[];
}
export interface Meta {
  ip?: string;
}
export interface ListQuery {
  q?: string;
  kind?: Kind;
  year?: number;
  scope: 'published' | 'drafts';
  page: number;
  pageSize: number;
}
export interface PublicationInput {
  title?: string;
  kind?: Kind;
  summary?: string;
  year?: number | null;
}

/**
 * Statistiques : publications (rapports, annuaires, tableaux) de la branche statistiques.
 *
 * Tout le monde, visiteurs compris, lit les publications et télécharge leur fichier une fois analysé. Un brouillon
 * n'existe que pour les responsables : les agents de la liste du module, et qui détient `statistics.manage`.
 */
@Injectable()
export class StatisticsService implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
  ) {}

  onModuleInit() {
    this.files.registerOwner(OWNER, {
      scanned: (f) => this.onScanned(f),
      purged: (ids) => this.onPurged(ids),
    });
  }

  private async record(
    action: string,
    actor: Actor,
    meta: Meta,
    id: string,
    details?: Record<string, unknown>,
  ) {
    await this.audit.record({
      action: `statistics.${action}`,
      userId: actor.id ?? undefined,
      ipAddress: meta.ip,
      objectType: 'statistics',
      objectId: id,
      details,
    });
  }

  // ------------------------------------------------------------------ droits

  private async isManager(actor: Actor): Promise<boolean> {
    if (!actor.id) return false;
    if (actor.permissions.includes(MANAGE)) return true;
    return !!(await this.prisma.statisticsManager.findUnique({ where: { userId: actor.id } }));
  }

  private async requireManager(actor: Actor) {
    if (!(await this.isManager(actor))) {
      throw new ForbiddenException('Réservé aux responsables des statistiques.');
    }
  }

  async abilities(actor: Actor) {
    return {
      manage: await this.isManager(actor),
      /** Désigner les responsables. */
      administer: !!actor.id && actor.permissions.includes(MANAGE),
    };
  }

  // ------------------------------------------------------------------ présentation

  private summary(p: StatisticsPublication, manager: boolean) {
    // Un lecteur ne voit le fichier qu'une fois analysé ; le responsable voit aussi son état.
    const visible = p.storedFileId && p.fileName && (manager || p.scanStatus === 'clean');
    return {
      id: p.id,
      title: p.title,
      kind: p.kind as Kind,
      summary: p.summary,
      year: p.year,
      status: p.status,
      publishedAt: p.publishedAt?.toISOString() ?? null,
      updatedAt: p.updatedAt.toISOString(),
      file: visible
        ? {
            name: p.fileName!,
            extension: p.fileExtension ?? '',
            size: Number(p.fileSize ?? 0),
            ...(manager ? { scanStatus: p.scanStatus ?? 'pending' } : {}),
          }
        : null,
    };
  }

  private async load(id: string, manager: boolean): Promise<StatisticsPublication> {
    const p = await this.prisma.statisticsPublication.findUnique({ where: { id } });
    if (!p || (p.status === 'draft' && !manager)) {
      throw new NotFoundException('Publication introuvable.');
    }
    return p;
  }

  // ------------------------------------------------------------------ lecture

  async list(actor: Actor, q: ListQuery) {
    const manager = await this.isManager(actor);
    if (q.scope === 'drafts' && !manager) {
      throw new ForbiddenException('Réservé aux responsables des statistiques.');
    }
    const where = {
      status: q.scope === 'drafts' ? ('draft' as const) : ('published' as const),
      ...(q.kind ? { kind: q.kind } : {}),
      ...(q.year ? { year: q.year } : {}),
      ...(q.q
        ? {
            id: {
              in: await matchIds(
                this.prisma,
                { table: 'statistics_publications', columns: ['title', 'summary'] },
                q.q,
              ),
            },
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.statisticsPublication.count({ where }),
      this.prisma.statisticsPublication.findMany({
        where,
        orderBy: [{ year: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return {
      items: rows.map((p) => this.summary(p, manager)),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  /** Années des publications publiées, pour le filtre. */
  async years() {
    const rows = await this.prisma.statisticsPublication.findMany({
      where: { status: 'published', year: { not: null } },
      select: { year: true },
      distinct: ['year'],
      orderBy: { year: 'desc' },
    });
    return { items: rows.map((r) => r.year!) };
  }

  async detail(id: string, actor: Actor) {
    const manager = await this.isManager(actor);
    const p = await this.load(id, manager);
    return {
      ...this.summary(p, manager),
      ...(manager ? { downloads: p.downloads } : {}),
      abilities: { manage: manager },
    };
  }

  // ------------------------------------------------------------------ gestion

  async create(
    actor: Actor,
    input: Required<Pick<PublicationInput, 'title' | 'kind' | 'summary'>> & PublicationInput,
    meta: Meta,
  ) {
    await this.requireManager(actor);
    const p = await this.prisma.statisticsPublication.create({
      data: {
        title: input.title,
        kind: input.kind,
        summary: input.summary,
        year: input.year ?? null,
        createdById: actor.id!,
      },
    });
    await this.record('created', actor, meta, p.id, { title: p.title, kind: p.kind });
    return this.detail(p.id, actor);
  }

  async update(id: string, actor: Actor, input: PublicationInput, meta: Meta) {
    await this.requireManager(actor);
    const p = await this.load(id, true);
    await this.prisma.statisticsPublication.update({ where: { id }, data: input });
    await this.record('updated', actor, meta, id, { fields: Object.keys(input), status: p.status });
    return this.detail(id, actor);
  }

  async publish(id: string, actor: Actor, meta: Meta) {
    await this.requireManager(actor);
    const p = await this.load(id, true);
    if (p.status !== 'draft') throw new ConflictException('Seul un brouillon peut être publié.');
    if (!p.storedFileId) throw new ConflictException('Joignez un fichier avant de publier.');
    if (p.scanStatus === 'pending' || p.scanStatus === null) {
      throw new ConflictException(
        'Le fichier est en cours d’analyse antivirus : réessayez dans un instant.',
      );
    }
    if (p.scanStatus !== 'clean') {
      throw new ConflictException('Le fichier n’a pas passé l’analyse antivirus : remplacez-le.');
    }
    await this.prisma.statisticsPublication.update({
      where: { id },
      data: { status: 'published', publishedAt: new Date() },
    });
    await this.record('published', actor, meta, id, { title: p.title });
    return this.detail(id, actor);
  }

  async unpublish(id: string, actor: Actor, meta: Meta) {
    await this.requireManager(actor);
    const p = await this.load(id, true);
    if (p.status === 'draft') {
      throw new ConflictException('Cette publication est déjà un brouillon.');
    }
    await this.prisma.statisticsPublication.update({
      where: { id },
      data: { status: 'draft', publishedAt: null },
    });
    await this.record('unpublished', actor, meta, id, { title: p.title });
    return this.detail(id, actor);
  }

  async remove(id: string, actor: Actor, meta: Meta) {
    await this.requireManager(actor);
    const p = await this.load(id, true);
    if (p.status !== 'draft') {
      throw new ConflictException(
        'Seul un brouillon peut être supprimé : remettez d’abord la publication en brouillon.',
      );
    }
    await this.prisma.statisticsPublication.delete({ where: { id } });
    if (p.storedFileId) await this.files.remove(p.storedFileId);
    await this.record('deleted', actor, meta, id, { title: p.title });
  }

  // ------------------------------------------------------------------ fichier

  async addFile(id: string, req: Request, actor: Actor, meta: Meta) {
    await this.requireManager(actor);
    const p = await this.load(id, true);
    // Un fichier publié ne se remplace pas à chaud : les lecteurs perdraient la publication pendant l'analyse.
    if (p.status !== 'draft') {
      throw new ConflictException('Remettez la publication en brouillon pour changer son fichier.');
    }
    const { file } = await this.files.receive(req, { ownerModule: OWNER, uploadedById: actor.id! });
    try {
      await this.prisma.statisticsPublication.update({
        where: { id },
        data: {
          storedFileId: file.id,
          fileName: file.name,
          fileExtension: file.extension,
          fileSize: BigInt(file.size),
          scanStatus: file.scanStatus,
        },
      });
    } catch (e) {
      await this.files.remove(file.id);
      throw e;
    }
    if (p.storedFileId) await this.files.remove(p.storedFileId);
    await this.record('file_added', actor, meta, id, { name: file.name });
    return this.detail(id, actor);
  }

  async download(id: string, res: Response, actor: Actor, meta: Meta) {
    const p = await this.load(id, await this.isManager(actor));
    // Un fichier non analysé ou infecté n'est servi à personne (EF-34).
    if (!p.storedFileId || p.scanStatus !== 'clean') {
      throw new NotFoundException('Fichier introuvable.');
    }
    await this.files.send(res, p.storedFileId, p.fileName ?? undefined);
    await this.prisma.statisticsPublication.update({
      where: { id },
      data: { downloads: { increment: 1 } },
    });
    await this.record('file_downloaded', actor, meta, id, { name: p.fileName });
  }

  async onScanned(stored: StoredFileView) {
    const p = await this.prisma.statisticsPublication.findUnique({
      where: { storedFileId: stored.id },
    });
    if (!p) return;
    const infected = stored.scanStatus === 'infected';
    await this.prisma.statisticsPublication.update({
      where: { id: p.id },
      data: {
        scanStatus: stored.scanStatus,
        // Une publication dont le fichier devient infecté repasse en brouillon : il n'est servi à personne.
        ...(infected ? { status: 'draft', publishedAt: null } : {}),
      },
    });
    if (infected) {
      await this.notifications.notifyUsers('statistics.quarantined', [stored.uploadedById], {
        content: `Votre fichier « ${p.fileName ?? ''} » a été mis en quarantaine : l’analyse antivirus a détecté une menace. Il n’est pas joint à la publication.`,
        link: `/statistiques/${p.id}`,
      });
    }
  }

  async onPurged(storedIds: string[]) {
    await this.prisma.statisticsPublication.updateMany({
      where: { storedFileId: { in: storedIds } },
      data: {
        storedFileId: null,
        fileName: null,
        fileExtension: null,
        fileSize: null,
        scanStatus: null,
      },
    });
  }

  // ------------------------------------------------------------------ responsables

  private readonly person = {
    id: true,
    firstName: true,
    lastName: true,
    employeeNumber: true,
    department: { select: { name: true } },
  } as const;

  private personView(u: {
    id: string;
    firstName: string;
    lastName: string;
    employeeNumber: string;
    department: { name: string } | null;
  }) {
    return {
      id: u.id,
      firstName: u.firstName,
      lastName: u.lastName,
      employeeNumber: u.employeeNumber,
      department: u.department?.name ?? null,
    };
  }

  async managers() {
    const listed = await this.prisma.statisticsManager.findMany();
    const users = await this.prisma.user.findMany({
      where: { id: { in: listed.map((m) => m.userId) } },
      select: this.person,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    return { items: users.map((u) => this.personView(u)) };
  }

  /** Agents actifs pas encore désignés, par nom ou matricule. */
  async candidates(q: string) {
    if (q.length < 2) return { items: [] };
    const [byText, listed] = await Promise.all([
      matchIds(
        this.prisma,
        { table: 'users', columns: ['first_name', 'last_name', 'employee_number'] },
        q,
      ),
      this.prisma.statisticsManager.findMany({ select: { userId: true } }),
    ]);
    const users = await this.prisma.user.findMany({
      where: { active: true, id: { in: byText, notIn: listed.map((m) => m.userId) } },
      select: this.person,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 20,
    });
    return { items: users.map((u) => this.personView(u)) };
  }

  async addManager(userId: string, actor: Actor, meta: Meta) {
    const user = await this.prisma.user.findFirst({ where: { id: userId, active: true } });
    if (!user) throw new BadRequestException('Cet agent n’existe pas ou son compte est inactif.');
    const existing = await this.prisma.statisticsManager.findUnique({ where: { userId } });
    if (!existing) {
      await this.prisma.statisticsManager.create({ data: { userId, addedById: actor.id! } });
      await this.record('manager_added', actor, meta, userId, {
        employeeNumber: user.employeeNumber,
      });
    }
    return this.managers();
  }

  async removeManager(userId: string, actor: Actor, meta: Meta) {
    const { count } = await this.prisma.statisticsManager.deleteMany({ where: { userId } });
    if (!count) throw new NotFoundException('Cet agent n’est pas responsable des statistiques.');
    await this.record('manager_removed', actor, meta, userId);
  }
}
