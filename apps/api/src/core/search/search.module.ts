import { Global, Module } from '@nestjs/common';
import { SearchController } from './search.controller.js';
import { SearchRegistry } from './search.registry.js';

/** Recherche globale du noyau (EF-04) : registre des fournisseurs et route `/api/search`. */
@Global()
@Module({ controllers: [SearchController], providers: [SearchRegistry], exports: [SearchRegistry] })
export class SearchModule {}
