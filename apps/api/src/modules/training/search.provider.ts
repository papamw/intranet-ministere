import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { Prisma } from '../../generated/prisma/client.js';
import {
  SearchRegistry,
  type SearchPage,
  type SearchRequest,
} from '../../core/search/search.registry.js';
import { excerptOf, matchIds, pageInOrder } from '../../core/search/text-match.js';

/** Recherche dans le catalogue (FOR-01) : formations actives seulement, jamais pour un visiteur. */
@Injectable()
export class TrainingSearch implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(SearchRegistry) private readonly registry: SearchRegistry,
  ) {}

  onModuleInit() {
    this.registry.register('training', 'training', {
      label: 'Formations',
      order: 70,
      permission: 'training.read',
      search: (req) => this.search(req),
    });
  }

  async search(req: SearchRequest): Promise<SearchPage> {
    const candidates = await matchIds(
      this.prisma,
      {
        table: 'training_courses',
        columns: ['title', 'description', 'theme', 'instructor'],
        where: Prisma.sql`active = true`,
      },
      req.text,
    );
    const rows = await this.prisma.trainingCourse.findMany({
      where: { id: { in: candidates }, active: true },
      select: { id: true, title: true, description: true, theme: true, updatedAt: true },
    });
    const { rows: page, total } = pageInOrder(candidates, rows, req.offset, req.limit);
    return {
      total,
      hits: page.map((r) => ({
        id: r.id,
        title: r.title,
        excerpt: excerptOf(r.description, req.text),
        link: `/formations/${r.id}`,
        date: r.updatedAt.toISOString(),
        meta: r.theme || undefined,
      })),
    };
  }
}
