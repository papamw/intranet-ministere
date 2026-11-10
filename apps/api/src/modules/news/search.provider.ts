import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import {
  SearchRegistry,
  type SearchPage,
  type SearchRequest,
} from '../../core/search/search.registry.js';
import { excerptOf, matchIds, pageInOrder } from '../../core/search/text-match.js';

/**
 * Recherche dans les actualités (EF-04). Seules les publications visibles de tous sont cherchées : publiées, date de
 * publication échue, non expirées — la règle de la liste publique. Ni brouillon, ni publication en attente de
 * validation, même pour leur auteur : la recherche ne sert pas à retrouver son travail en cours (« Mes publications »).
 */
@Injectable()
export class NewsSearch implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(SearchRegistry) private readonly registry: SearchRegistry,
  ) {}

  onModuleInit() {
    this.registry.register('news', 'news', {
      label: 'Actualités et annonces',
      order: 10,
      permission: 'news.read',
      search: (req) => this.search(req),
    });
  }

  async search(req: SearchRequest): Promise<SearchPage> {
    const now = new Date();
    const candidates = await matchIds(
      this.prisma,
      {
        table: 'news_posts',
        columns: ['title', 'body_text'],
        dateColumn: 'publish_at',
      },
      req.text,
    );
    const rows = await this.prisma.newsPost.findMany({
      where: {
        id: { in: candidates },
        status: 'published',
        publishAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { id: true, title: true, bodyText: true, publishAt: true, categoryId: true },
    });
    const { rows: page, total } = pageInOrder(candidates, rows, req.offset, req.limit);
    const categories = new Map(
      (
        await this.prisma.category.findMany({
          where: { id: { in: page.map((r) => r.categoryId) } },
          select: { id: true, name: true },
        })
      ).map((c) => [c.id, c.name]),
    );
    return {
      total,
      hits: page.map((r) => ({
        id: r.id,
        title: r.title,
        excerpt: excerptOf(r.bodyText, req.text),
        link: `/actualites/${r.id}`,
        date: r.publishAt?.toISOString(),
        meta: categories.get(r.categoryId),
      })),
    };
  }
}
