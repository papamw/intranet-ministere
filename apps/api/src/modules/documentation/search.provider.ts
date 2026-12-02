import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import {
  SearchRegistry,
  type SearchPage,
  type SearchRequest,
} from '../../core/search/search.registry.js';
import { excerptOf, matchIds, pageInOrder } from '../../core/search/text-match.js';

/** Recherche dans la documentation (DOC-06) : les textes publiés seulement, jamais un brouillon, même pour un responsable. */
@Injectable()
export class DocumentationSearch implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(SearchRegistry) private readonly registry: SearchRegistry,
  ) {}

  onModuleInit() {
    this.registry.register('documentation', 'documentation', {
      label: 'Documentation',
      order: 15,
      permission: 'documentation.read',
      search: (req) => this.search(req),
    });
  }

  async search(req: SearchRequest): Promise<SearchPage> {
    const candidates = await matchIds(
      this.prisma,
      {
        table: 'documentation_texts',
        columns: ['title', 'reference', 'summary'],
        dateColumn: 'effective_on',
      },
      req.text,
    );
    const rows = await this.prisma.documentationText.findMany({
      where: { id: { in: candidates }, status: { in: ['in_force', 'repealed'] } },
      select: {
        id: true,
        title: true,
        reference: true,
        summary: true,
        effectiveOn: true,
        status: true,
      },
    });
    const { rows: page, total } = pageInOrder(candidates, rows, req.offset, req.limit);
    return {
      total,
      hits: page.map((r) => ({
        id: r.id,
        title: r.reference ? `${r.reference} — ${r.title}` : r.title,
        excerpt: excerptOf(r.summary, req.text),
        link: `/documentation/${r.id}`,
        date: r.effectiveOn?.toISOString(),
        meta: r.status === 'repealed' ? 'Abrogé' : 'En vigueur',
      })),
    };
  }
}
