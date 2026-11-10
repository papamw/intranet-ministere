import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { Prisma } from '../../generated/prisma/client.js';
import {
  SearchRegistry,
  type SearchPage,
  type SearchRequest,
  type SearchViewer,
} from '../../core/search/search.registry.js';
import { matchIds, pageInOrder } from '../../core/search/text-match.js';
import { visibleAnywhereWhere, type Viewer } from './access.js';

/**
 * Recherche dans les noms de fichiers du Partage de données (EF-04). Le texte des fichiers n'est pas indexé (phase 7).
 * Les droits sont ceux des listes : `visibleAnywhereWhere`, la même règle que « Documents récents » ; un fichier sans
 * version saine, en corbeille ou dans un espace inactif n'apparaît jamais, pas même à son déposant.
 */
@Injectable()
export class DocumentsSearch implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(SearchRegistry) private readonly registry: SearchRegistry,
  ) {}

  onModuleInit() {
    this.registry.register('documents', 'documents', {
      label: 'Partage de données',
      order: 20,
      permission: 'documents.read',
      search: (req, viewer) => this.search(req, viewer),
    });
  }

  async search(req: SearchRequest, sv: SearchViewer): Promise<SearchPage> {
    const v: Viewer = { id: sv.userId, departmentId: sv.departmentId, permissions: sv.permissions };
    const candidates = await matchIds(
      this.prisma,
      {
        table: 'documents_files',
        columns: ['name'],
        dateColumn: 'updated_at',
        where: Prisma.sql`deleted_at IS NULL AND current_version_id IS NOT NULL`,
      },
      req.text,
    );
    const own = v.departmentId
      ? await this.prisma.documentsSpace.findMany({
          where: { departmentId: v.departmentId },
          select: { id: true },
        })
      : [];
    const rows = await this.prisma.documentsFile.findMany({
      where: {
        id: { in: candidates },
        deletedAt: null,
        currentVersionId: { not: null },
        space: { active: true },
        ...visibleAnywhereWhere(
          v,
          own.map((s) => s.id),
        ),
      },
      select: {
        id: true,
        name: true,
        extension: true,
        updatedAt: true,
        space: { select: { name: true } },
      },
    });
    const { rows: page, total } = pageInOrder(candidates, rows, req.offset, req.limit);
    return {
      total,
      hits: page.map((r) => ({
        id: r.id,
        title: r.name,
        excerpt: '',
        link: `/documents/fichiers/${r.id}`,
        date: r.updatedAt.toISOString(),
        meta: r.space.name,
      })),
    };
  }
}
