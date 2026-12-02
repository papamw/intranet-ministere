import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import {
  SearchRegistry,
  type SearchPage,
  type SearchRequest,
} from '../../core/search/search.registry.js';
import { excerptOf, matchIds, pageInOrder } from '../../core/search/text-match.js';

/** Recherche globale : les publications publiées seulement, jamais un brouillon. */
@Injectable()
export class StatisticsSearch implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(SearchRegistry) private readonly registry: SearchRegistry,
  ) {}

  onModuleInit() {
    this.registry.register('statistics', 'statistics', {
      label: 'Statistiques',
      order: 17,
      permission: 'statistics.read',
      search: (req) => this.search(req),
    });
  }

  async search(req: SearchRequest): Promise<SearchPage> {
    const candidates = await matchIds(
      this.prisma,
      {
        table: 'statistics_publications',
        columns: ['title', 'summary'],
        dateColumn: 'published_at',
      },
      req.text,
    );
    const rows = await this.prisma.statisticsPublication.findMany({
      where: { id: { in: candidates }, status: 'published' },
      select: { id: true, title: true, summary: true, year: true, publishedAt: true },
    });
    const { rows: page, total } = pageInOrder(candidates, rows, req.offset, req.limit);
    return {
      total,
      hits: page.map((r) => ({
        id: r.id,
        title: r.title,
        excerpt: excerptOf(r.summary, req.text),
        link: `/statistiques/${r.id}`,
        date: r.publishedAt?.toISOString(),
        meta: r.year ? String(r.year) : undefined,
      })),
    };
  }
}
