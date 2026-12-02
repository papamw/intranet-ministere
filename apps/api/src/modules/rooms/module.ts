import { Module } from '@nestjs/common';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

/** Module « Réservation de salles ». Ne dépend que du noyau. */
@Module({
  controllers: [RoomsController],
  providers: [RoomsService],
})
export default class RoomsModule {}
