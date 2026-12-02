import { Module } from '@nestjs/common';
import {
  ApplicationsController,
  DomainsController,
  IdeasController,
} from './applications.controller.js';
import { ApplicationsService } from './applications.service.js';
import { DomainsService } from './domains.service.js';
import { IdeasService } from './ideas.service.js';
import { ApplicationsSearch } from './search.provider.js';

/** Module « Applications DSSI » (phase 4). Ne dépend que du noyau. */
@Module({
  // Les routes fixes (domaines, idées) passent avant `:id`.
  controllers: [DomainsController, IdeasController, ApplicationsController],
  providers: [ApplicationsService, DomainsService, IdeasService, ApplicationsSearch],
})
export default class ApplicationsModule {}
