import { Module } from '@nestjs/common';
import { AuditModule } from './core/audit/audit.module.js';
import { AuthModule } from './core/auth/auth.module.js';
import { DatabaseModule } from './core/database/database.module.js';
import { HealthController } from './core/health/health.controller.js';
import { SettingsModule } from './core/settings/settings.service.js';

/** Noyau de la phase 1. Le mécanisme de modules (manifestes, menu) s'y branche ensuite. */
@Module({
  imports: [DatabaseModule, SettingsModule, AuditModule, AuthModule],
  controllers: [HealthController],
})
export class AppModule {}
