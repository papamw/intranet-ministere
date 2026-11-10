import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { AuditService } from '../../core/audit/audit.service.js';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';

const KIND = 'application';

/** Domaines de départ (filtres de la maquette, EF-50), créés une fois si l'administrateur n'en a encore aucun. */
const DEFAULTS = ['Administration', 'Suivi et pilotage', 'Ressources humaines', 'Support'];

const dto = (c: { id: string; name: string; sortOrder: number }) => ({
  id: c.id,
  name: c.name,
  sortOrder: c.sortOrder,
});

@Injectable()
export class DomainsService implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async onModuleInit() {
    if ((await this.prisma.category.count({ where: { kind: KIND } })) > 0) return;
    await this.prisma.category.createMany({
      data: DEFAULTS.map((name, i) => ({ kind: KIND, name, sortOrder: (i + 1) * 10 })),
      skipDuplicates: true,
    });
  }

  async list(includeHidden: boolean) {
    const [domains, counts] = await Promise.all([
      this.prisma.category.findMany({
        where: { kind: KIND },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.applicationsApp.groupBy({
        by: ['domainId'],
        where: includeHidden ? {} : { visible: true },
        _count: { _all: true },
      }),
    ]);
    const used = new Map(counts.map((c) => [c.domainId, c._count._all]));
    return domains.map((c) => ({ ...dto(c), applications: used.get(c.id) ?? 0 }));
  }

  find(id: string) {
    return this.prisma.category.findFirst({ where: { id, kind: KIND } });
  }

  private async record(
    action: string,
    actorId: string,
    ip: string | undefined,
    id: string,
    details: Record<string, unknown>,
  ) {
    await this.audit.record({
      action: `applications.${action}`,
      userId: actorId,
      ipAddress: ip,
      objectType: 'category',
      objectId: id,
      details,
    });
  }

  async create(input: { name: string; sortOrder?: number }, actorId: string, ip?: string) {
    try {
      const created = await this.prisma.category.create({
        data: { kind: KIND, name: input.name, sortOrder: input.sortOrder ?? 100 },
      });
      await this.record('domain_created', actorId, ip, created.id, { name: input.name });
      return dto(created);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new ConflictException('Un domaine porte déjà ce nom.');
      throw e;
    }
  }

  async update(
    id: string,
    input: { name?: string; sortOrder?: number },
    actorId: string,
    ip?: string,
  ) {
    if (!(await this.find(id))) throw new NotFoundException('Domaine inconnu.');
    try {
      const updated = await this.prisma.category.update({ where: { id }, data: input });
      await this.record('domain_updated', actorId, ip, id, { fields: Object.keys(input) });
      return dto(updated);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new ConflictException('Un domaine porte déjà ce nom.');
      throw e;
    }
  }

  async remove(id: string, actorId: string, ip?: string) {
    const domain = await this.find(id);
    if (!domain) throw new NotFoundException('Domaine inconnu.');
    if (await this.prisma.applicationsApp.count({ where: { domainId: id } })) {
      throw new ConflictException(
        'Ce domaine contient des applications : il ne peut pas être supprimé.',
      );
    }
    await this.prisma.category.delete({ where: { id } });
    await this.record('domain_deleted', actorId, ip, id, { name: domain.name });
  }
}
