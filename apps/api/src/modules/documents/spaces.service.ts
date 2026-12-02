import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { z } from 'zod';
import { AuditService } from '../../core/audit/audit.service.js';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { canContribute, isManager, levelsFor, type SpaceRef, type Viewer } from './access.js';
import type { spaceSchema, updateSpaceSchema } from './schemas.js';

export const COMMON_SPACE_NAME = 'Espace commun du ministère';

export interface LoadedSpace extends SpaceRef {
  id: string;
  name: string;
  active: boolean;
}

/** Espaces documentaires (EF-30) et contributeurs désignés de l'espace commun. */
@Injectable()
export class SpacesService implements OnApplicationBootstrap {
  private readonly log = new Logger('Partage');

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /**
   * Première installation : un espace par direction et un espace commun (EF-30). Ensuite la liste appartient à
   * l'administrateur : un espace qu'il a retiré n'est jamais recréé.
   */
  async onApplicationBootstrap() {
    await this.ensureInitialSpaces();
  }

  async ensureInitialSpaces(): Promise<number> {
    if ((await this.prisma.documentsSpace.count()) > 0) return 0;
    const departments = await this.prisma.department.findMany({ orderBy: { createdAt: 'asc' } });
    const data = [
      ...departments.map((d, i) => ({ name: d.name, departmentId: d.id, sortOrder: (i + 1) * 10 })),
      { name: COMMON_SPACE_NAME, departmentId: null, sortOrder: (departments.length + 1) * 10 },
    ];
    await this.prisma.documentsSpace.createMany({ data });
    this.log.log(`${data.length} espaces documentaires créés.`);
    return data.length;
  }

  /** Espace avec ses contributeurs ; 404 s'il n'existe pas ou s'il est désactivé (sauf pour l'administrateur). */
  async load(v: Viewer, id: string): Promise<LoadedSpace> {
    const s = await this.prisma.documentsSpace.findUnique({
      where: { id },
      include: { contributors: { select: { userId: true } } },
    });
    if (!s || (!s.active && !isManager(v))) throw new NotFoundException('Espace introuvable.');
    return {
      id: s.id,
      name: s.name,
      active: s.active,
      departmentId: s.departmentId,
      contributorIds: s.contributors.map((c) => c.userId),
    };
  }

  /** Espaces où `v` peut déposer (corbeille, notifications). */
  async contributable(v: Viewer): Promise<LoadedSpace[]> {
    const all = await this.prisma.documentsSpace.findMany({
      include: { contributors: { select: { userId: true } } },
    });
    return all
      .map((s) => ({
        id: s.id,
        name: s.name,
        active: s.active,
        departmentId: s.departmentId,
        contributorIds: s.contributors.map((c) => c.userId),
      }))
      .filter((s) => canContribute(v, s));
  }

  async list(v: Viewer) {
    const rows = await this.prisma.documentsSpace.findMany({
      where: isManager(v) ? {} : { active: true },
      include: { contributors: { select: { userId: true } } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map((s) => {
      const ref = {
        departmentId: s.departmentId,
        contributorIds: s.contributors.map((c) => c.userId),
      };
      return {
        id: s.id,
        name: s.name,
        departmentId: s.departmentId,
        common: s.departmentId === null,
        active: s.active,
        sortOrder: s.sortOrder,
        /** L'espace de la direction de l'utilisateur, ouvert par défaut. */
        mine: s.departmentId !== null && s.departmentId === v.departmentId,
        canContribute: canContribute(v, ref),
        accessLevels: levelsFor(ref),
      };
    });
  }

  async create(input: z.infer<typeof spaceSchema>, userId: string, ip?: string) {
    if (input.departmentId) {
      const dept = await this.prisma.department.findUnique({ where: { id: input.departmentId } });
      if (!dept) throw new BadRequestException('Direction inconnue.');
    }
    const s = await this.prisma.documentsSpace.create({ data: input });
    await this.audit.record({
      action: 'documents.space_created',
      userId,
      objectType: 'documents_space',
      objectId: s.id,
      ipAddress: ip,
      details: { name: s.name, departmentId: s.departmentId },
    });
    return s;
  }

  async update(id: string, input: z.infer<typeof updateSpaceSchema>, userId: string, ip?: string) {
    const before = await this.prisma.documentsSpace.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Espace introuvable.');
    const s = await this.prisma.documentsSpace.update({ where: { id }, data: input });
    await this.audit.record({
      action: 'documents.space_updated',
      userId,
      objectType: 'documents_space',
      objectId: id,
      ipAddress: ip,
      details: { before: { name: before.name, active: before.active }, after: input },
    });
    return s;
  }

  async contributors(id: string) {
    const rows = await this.prisma.documentsSpaceContributor.findMany({ where: { spaceId: id } });
    const users = await this.prisma.user.findMany({
      where: { id: { in: rows.map((r) => r.userId) } },
      select: { id: true, firstName: true, lastName: true, employeeNumber: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    return users.map((u) => ({
      id: u.id,
      name: `${u.firstName} ${u.lastName}`,
      employeeNumber: u.employeeNumber,
    }));
  }

  /** Contributeurs désignés : seulement pour un espace sans direction (l'espace commun). */
  async setContributors(id: string, userIds: string[], actorId: string, ip?: string) {
    const space = await this.prisma.documentsSpace.findUnique({ where: { id } });
    if (!space) throw new NotFoundException('Espace introuvable.');
    if (space.departmentId !== null) {
      throw new BadRequestException(
        'Les contributeurs d’un espace de direction sont ceux de la direction.',
      );
    }
    const unique = [...new Set(userIds)];
    const found = await this.prisma.user.count({ where: { id: { in: unique } } });
    if (found !== unique.length) throw new BadRequestException('Utilisateur inconnu.');
    await this.prisma.$transaction([
      this.prisma.documentsSpaceContributor.deleteMany({ where: { spaceId: id } }),
      this.prisma.documentsSpaceContributor.createMany({
        data: unique.map((userId) => ({ spaceId: id, userId })),
      }),
    ]);
    await this.audit.record({
      action: 'documents.space_contributors_changed',
      userId: actorId,
      objectType: 'documents_space',
      objectId: id,
      ipAddress: ip,
      details: { userIds: unique },
    });
    return this.contributors(id);
  }
}
