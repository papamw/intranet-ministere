import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  SearchRegistry,
  type SearchPage,
  type SearchRequest,
} from '../../core/search/search.registry.js';
import { DirectoryService } from './directory.service.js';

/** Recherche d'un agent (EF-04) : réservée à ceux qui ont `directory.read`, donc jamais aux visiteurs. */
@Injectable()
export class DirectorySearch implements OnModuleInit {
  constructor(
    @Inject(SearchRegistry) private readonly registry: SearchRegistry,
    @Inject(DirectoryService) private readonly directory: DirectoryService,
  ) {}

  onModuleInit() {
    this.registry.register('directory', 'directory', {
      label: 'Annuaire des agents',
      order: 50,
      permission: 'directory.read',
      search: (req) => this.search(req),
    });
  }

  async search(req: SearchRequest): Promise<SearchPage> {
    const size = Math.max(1, req.limit);
    const page = Math.floor(req.offset / size) + 1;
    const res = await this.directory.list({ q: req.text, page });
    return {
      total: res.total,
      hits: res.items.slice(req.offset % size, size).map((u) => ({
        id: u.id,
        title: DirectoryService.label(u),
        excerpt: u.email,
        link: `/annuaire?q=${encodeURIComponent(u.lastName)}`,
        meta: u.department?.name,
      })),
    };
  }
}
