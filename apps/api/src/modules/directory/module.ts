import { Module } from '@nestjs/common';
import { DirectoryController } from './directory.controller.js';
import { DirectoryService } from './directory.service.js';
import { DirectorySearch } from './search.provider.js';

/** Module d'essai « Annuaire des agents » (phase 6) : lecture seule des comptes. Ne dépend que du noyau. */
@Module({
  controllers: [DirectoryController],
  providers: [DirectoryService, DirectorySearch],
})
export default class DirectoryModule {}
