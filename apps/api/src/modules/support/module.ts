import { Module } from '@nestjs/common';
import { SupportSearch } from './search.provider.js';
import { SupportController } from './support.controller.js';
import { SupportService } from './support.service.js';

/** Module « Support informatique ». Ne dépend que du noyau. */
@Module({
  controllers: [SupportController],
  providers: [SupportService, SupportSearch],
})
export default class SupportModule {}
