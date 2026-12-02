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

const KIND = 'tool';

/** Catégories de départ (filtres de la maquette, EF-40), créées une fois si l'administrateur n'en a encore aucune. */
const DEFAULTS = ['Bureautique', 'Sécurité', 'Réseau', 'Développement', 'Pilotes'];

const dto = (c: { id: string; name: string; sortOrder: number }) => ({
  id: c.id,
  name: c.name,
  sortOrder: c.sortOrder,
});

@Injectable()
export class CategoriesService implements OnModuleInit {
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

  async list() {
    const [categories, counts] = await Promise.all([
      this.prisma.category.findMany({
        where: { kind: KIND },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.toolsTool.groupBy({
        by: ['categoryId'],
        where: { active: true },
        _count: { _all: true },
      }),
    ]);
    const used = new Map(counts.map((c) => [c.categoryId, c._count._all]));
    return categories.map((c) => ({ ...dto(c), tools: used.get(c.id) ?? 0 }));
  }

  find(id: string) {
    return this.prisma.category.findFirst({ where: { id, kind: KIND } });
  }

  async create(input: { name: string; sortOrder?: number }, actorId: string, ip?: string) {
    try {
      const created = await this.prisma.category.create({
        data: { kind: KIND, name: input.name, sortOrder: input.sortOrder ?? 100 },
      });
      await this.audit.record({
        action: 'tools.category_created',
        userId: actorId,
        ipAddress: ip,
        objectType: 'category',
        objectId: created.id,
        details: { name: input.name },
      });
      return dto(created);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new ConflictException('Une catégorie porte déjà ce nom.');
      throw e;
    }
  }

  async update(
    id: string,
    input: { name?: string; sortOrder?: number },
    actorId: string,
    ip?: string,
  ) {
    if (!(await this.find(id))) throw new NotFoundException('Catégorie inconnue.');
    try {
      const updated = await this.prisma.category.update({ where: { id }, data: input });
      await this.audit.record({
        action: 'tools.category_updated',
        userId: actorId,
        ipAddress: ip,
        objectType: 'category',
        objectId: id,
        details: { fields: Object.keys(input) },
      });
      return dto(updated);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new ConflictException('Une catégorie porte déjà ce nom.');
      throw e;
    }
  }

  async remove(id: string, actorId: string, ip?: string) {
    const category = await this.find(id);
    if (!category) throw new NotFoundException('Catégorie inconnue.');
    if (await this.prisma.toolsTool.count({ where: { categoryId: id } })) {
      throw new ConflictException(
        'Cette catégorie contient des outils : elle ne peut pas être supprimée.',
      );
    }
    await this.prisma.category.delete({ where: { id } });
    await this.audit.record({
      action: 'tools.category_deleted',
      userId: actorId,
      ipAddress: ip,
      objectType: 'category',
      objectId: id,
      details: { name: category.name },
    });
  }
}
