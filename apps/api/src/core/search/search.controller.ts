import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import type { AuthedRequest } from '../auth/auth.types.js';
import { OpenRead } from '../auth/decorators.js';
import { parseBody } from '../auth/schemas.js';
import { VISITOR_ROLE } from '../database/core-data.js';
import { ModuleRegistryService } from '../modules/registry.service.js';
import { SearchRegistry, type SearchViewer } from './search.registry.js';
import { RateLimit } from '../security/rate-limit.js';

const GROUP_SIZE = 5;
const PAGE_SIZE = 25;

export const searchQuerySchema = z.object({
  q: z
    .string()
    .transform((v) => v.normalize('NFC').replace(/\s+/g, ' ').trim())
    .pipe(
      z
        .string()
        .min(2, 'Saisissez au moins 2 caractères.')
        .max(100, 'La recherche est limitée à 100 caractères.'),
    ),
  type: z
    .string()
    .regex(/^[a-z][a-z0-9-]{0,40}$/)
    .optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
});

/**
 * Recherche globale (EF-04). Ouverte aux visiteurs (AD-11) : leurs droits sont ceux du rôle visiteur, donc les
 * fournisseurs ne renvoient que le public. Sans `type` : les premiers résultats de chaque groupe ; avec `type` :
 * tout un groupe, paginé.
 */
@Controller('search')
export class SearchController {
  constructor(
    @Inject(SearchRegistry) private readonly search: SearchRegistry,
    @Inject(ModuleRegistryService) private readonly modules: ModuleRegistryService,
  ) {}

  @RateLimit({ name: 'search', max: 60, windowSeconds: 60, by: 'account' })
  @Get()
  @OpenRead()
  async run(@Query() query: unknown, @Req() req: AuthedRequest) {
    const q = parseBody(searchQuerySchema, query);
    const roles = req.auth?.roles ?? [VISITOR_ROLE];
    const permissions = req.auth?.permissions ?? req.visitor?.permissions ?? [];
    const viewer: SearchViewer = {
      userId: req.auth?.user.id ?? null,
      departmentId: req.auth?.user.department?.id ?? null,
      roles,
      permissions,
    };
    // Modules que l'utilisateur voit : activés et dont il est destinataire (comme le menu).
    const active = new Set(
      (await this.modules.visibleFor(roles))
        .filter((m) => m.enabled && !m.comingSoon)
        .map((m) => m.id),
    );
    const groups = this.search.available(active, permissions);
    const wanted = q.type ? groups.filter((g) => g.type === q.type) : groups;

    const results = await Promise.all(
      wanted.map(async (g) => {
        const single = !!q.type;
        const page = await this.search.run(
          g.type,
          g.provider,
          {
            text: q.q,
            limit: single ? PAGE_SIZE : GROUP_SIZE,
            offset: single ? (q.page - 1) * PAGE_SIZE : 0,
          },
          viewer,
        );
        return { type: g.type, label: g.label, ...page };
      }),
    );
    return {
      query: q.q,
      page: q.page,
      pageSize: PAGE_SIZE,
      groups: results.map(({ failed, ...g }) => ({
        ...g,
        ...(failed ? { unavailable: true } : {}),
      })),
      total: results.reduce((n, g) => n + g.total, 0),
    };
  }
}
