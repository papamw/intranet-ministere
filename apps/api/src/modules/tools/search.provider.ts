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

/** Recherche dans le catalogue d'outils (EF-04) : outils actifs ayant au moins une version saine. */
@Injectable()
export class ToolsSearch implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(SearchRegistry) private readonly registry: SearchRegistry,
  ) {}

  onModuleInit() {
    this.registry.register('tools', 'tools', {
      label: 'Outils informatiques',
      order: 30,
      permission: 'tools.read',
      search: (req) => this.search(req),
    });
  }

  async search(req: SearchRequest): Promise<SearchPage> {
    const candidates = await matchIds(
      this.prisma,
      {
        table: 'tools_tools',
        columns: ['name', 'description'],
        where: Prisma.sql`active = true`,
      },
      req.text,
    );
    const rows = await this.prisma.toolsTool.findMany({
      where: { id: { in: candidates }, active: true, versions: { some: { scanStatus: 'clean' } } },
      select: { id: true, name: true, description: true, platforms: true, updatedAt: true },
    });
    const { rows: page, total } = pageInOrder(candidates, rows, req.offset, req.limit);
    return {
      total,
      hits: page.map((r) => ({
        id: r.id,
        title: r.name,
        excerpt: excerptOf(r.description, req.text),
        link: '/outils',
        date: r.updatedAt.toISOString(),
        meta: r.platforms.join(', '),
      })),
    };
  }
}
