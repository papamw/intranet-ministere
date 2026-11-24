import { Module } from '@nestjs/common';
import { DocumentationController } from './documentation.controller.js';
import { DocumentationService } from './documentation.service.js';
import { DocumentationSearch } from './search.provider.js';

/** Module « Documentation » : textes officiels et procédures. Ne dépend que du noyau. */
@Module({
  controllers: [DocumentationController],
  providers: [DocumentationService, DocumentationSearch],
})
export default class DocumentationModule {}
