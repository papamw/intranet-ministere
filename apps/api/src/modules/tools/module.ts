import { Module } from '@nestjs/common';
import { CategoriesService } from './categories.service.js';
import { CategoriesController, RequestsController, ToolsController } from './tools.controller.js';
import { RequestsService } from './requests.service.js';
import { ToolsService } from './tools.service.js';
import { ToolsSearch } from './search.provider.js';

/** Module « Outils informatiques » (phase 4). Ne dépend que du noyau. */
@Module({
  // Les routes fixes (catégories, demandes) passent avant `:id`.
  controllers: [CategoriesController, RequestsController, ToolsController],
  providers: [ToolsService, CategoriesService, RequestsService, ToolsSearch],
})
export default class ToolsModule {}
