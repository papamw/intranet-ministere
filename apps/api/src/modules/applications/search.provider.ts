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

/** Recherche dans les fiches d'applications (EF-04) : fiches visibles seulement. */
@Injectable()
export class ApplicationsSearch implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(SearchRegistry) private readonly registry: SearchRegistry,
  ) {}

  onModuleInit() {
    this.registry.register('applications', 'applications', {
      label: 'Applications DSSI',
      order: 40,
      permission: 'applications.read',
      search: (req) => this.search(req),
    });
  }

  async search(req: SearchRequest): Promise<SearchPage> {
    const candidates = await matchIds(
      this.prisma,
      {
        table: 'applications_apps',
        columns: ['name', 'description', 'service'],
        where: Prisma.sql`visible = true`,
      },
      req.text,
    );
    const rows = await this.prisma.applicationsApp.findMany({
      where: { id: { in: candidates }, visible: true },
      select: { id: true, name: true, description: true, service: true, updatedAt: true },
    });
    const { rows: page, total } = pageInOrder(candidates, rows, req.offset, req.limit);
    return {
      total,
      hits: page.map((r) => ({
        id: r.id,
        title: r.name,
        excerpt: excerptOf(r.description, req.text),
        link: '/applications',
        date: r.updatedAt.toISOString(),
        meta: r.service,
      })),
    };
  }
}
