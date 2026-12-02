import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import {
  SearchRegistry,
  type SearchPage,
  type SearchRequest,
  type SearchViewer,
} from '../../core/search/search.registry.js';
import { excerptOf, matchIds, pageInOrder } from '../../core/search/text-match.js';
import { MANAGE, reference } from './support.service.js';

/**
 * Recherche dans les demandes (SUP-08). Un agent retrouve ses propres demandes ; un technicien, toutes. Jamais celles
 * d'autrui : le filtre est appliqué ici, dans la requête, pas après coup. Les notes internes ne sont pas cherchées.
 */
@Injectable()
export class SupportSearch implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(SearchRegistry) private readonly registry: SearchRegistry,
  ) {}

  onModuleInit() {
    this.registry.register('support', 'support', {
      label: 'Demandes d’assistance',
      order: 60,
      permission: 'support.create',
      search: (req, viewer) => this.search(req, viewer),
    });
  }

  async search(req: SearchRequest, viewer: SearchViewer): Promise<SearchPage> {
    if (!viewer.userId) return { hits: [], total: 0 };
    const candidates = await matchIds(
      this.prisma,
      { table: 'support_tickets', columns: ['title', 'description'], dateColumn: 'created_at' },
      req.text,
    );
    const manager = viewer.permissions.includes(MANAGE);
    const rows = await this.prisma.supportTicket.findMany({
      where: { id: { in: candidates }, ...(manager ? {} : { requesterId: viewer.userId }) },
      select: {
        id: true,
        title: true,
        description: true,
        number: true,
        numberYear: true,
        createdAt: true,
        status: true,
      },
    });
    const { rows: page, total } = pageInOrder(candidates, rows, req.offset, req.limit);
    return {
      total,
      hits: page.map((r) => ({
        id: r.id,
        title: `${reference(r)} — ${r.title}`,
        excerpt: excerptOf(r.description, req.text),
        link: `/support/${r.id}`,
        date: r.createdAt.toISOString(),
      })),
    };
  }
}
