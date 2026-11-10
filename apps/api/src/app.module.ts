import { Module, type DynamicModule } from '@nestjs/common';
import { AdminModule } from './core/admin/admin.module.js';
import { AccessControlModule } from './core/auth/access-control.module.js';
import { AuditModule } from './core/audit/audit.module.js';
import { AuthModule } from './core/auth/auth.module.js';
import { DatabaseModule } from './core/database/database.module.js';
import { FilesModule } from './core/files/files.module.js';
import { SearchModule } from './core/search/search.module.js';
import { HomeBlocksModule } from './core/home/home-block.registry.js';
import { JobsModule } from './core/jobs/jobs.module.js';
import { NotificationsModule } from './core/notifications/notifications.module.js';
import { HealthController } from './core/health/health.controller.js';
import type { DiscoveredModule } from './core/modules/discovery.js';
import { CoreModulesModule } from './core/modules/modules.module.js';
import { SettingsModule } from './core/settings/settings.service.js';

/**
 * Application = noyau + modules découverts au démarrage (AD-04).
 * Le noyau ne cite aucun module : `discovered` vient de `discoverModules()`.
 */
@Module({})
export class AppModule {
  static forRoot(discovered: DiscoveredModule[]): DynamicModule {
    return {
      module: AppModule,
      imports: [
        DatabaseModule,
        SettingsModule,
        AuditModule,
        AuthModule,
        CoreModulesModule.forRoot(discovered),
        JobsModule,
        HomeBlocksModule,
        SearchModule,
        NotificationsModule,
        FilesModule,
        AdminModule,
        AccessControlModule,
        ...discovered.flatMap((d) => (d.nestModule ? [d.nestModule] : [])),
      ],
      controllers: [HealthController],
    };
  }
}
