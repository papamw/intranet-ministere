import { Module } from '@nestjs/common';
import { StatisticsSearch } from './search.provider.js';
import { StatisticsController } from './statistics.controller.js';
import { StatisticsService } from './statistics.service.js';

/** Module « Statistiques » : publications de la branche statistiques. Ne dépend que du noyau. */
@Module({
  controllers: [StatisticsController],
  providers: [StatisticsService, StatisticsSearch],
})
export default class StatisticsModule {}
