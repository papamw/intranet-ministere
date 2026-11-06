import { Module } from '@nestjs/common';
import { HealthController } from './core/health/health.controller.js';

/** Noyau minimal de la phase 0. Le mécanisme de modules arrive en phase 1. */
@Module({ controllers: [HealthController] })
export class AppModule {}
