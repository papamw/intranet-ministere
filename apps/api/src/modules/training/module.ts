import { Module } from '@nestjs/common';
import { TrainingSearch } from './search.provider.js';
import { TrainingController } from './training.controller.js';
import { TrainingService } from './training.service.js';

/** Module « Formations ». Ne dépend que du noyau. */
@Module({
  controllers: [TrainingController],
  providers: [TrainingService, TrainingSearch],
})
export default class TrainingModule {}
