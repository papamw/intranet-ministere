import { Module } from '@nestjs/common';
import { DocumentsController, SpacesController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';
import { SpacesService } from './spaces.service.js';
import { DocumentsSearch } from './search.provider.js';

/** Module « Partage de données » (phase 3). Ne dépend que du noyau. */
@Module({
  controllers: [SpacesController, DocumentsController],
  providers: [DocumentsService, SpacesService, DocumentsSearch],
})
export default class DocumentsModule {}
