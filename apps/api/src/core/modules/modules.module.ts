import { Module, type DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { DiscoveredModule } from './discovery.js';
import { MenuController } from './menu.controller.js';
import { ModuleEnabledGuard } from './module-enabled.guard.js';
import { ModulesAdminController } from './modules-admin.controller.js';
import { DISCOVERED_MODULES, ModuleRegistryService } from './registry.service.js';

/** Mécanisme de modules du noyau : registre, menu, administration, garde « module activé ». */
@Module({})
export class CoreModulesModule {
  static forRoot(discovered: DiscoveredModule[]): DynamicModule {
    return {
      module: CoreModulesModule,
      global: true, // le registre est utilisé par l'administration du noyau
      controllers: [MenuController, ModulesAdminController],
      providers: [
        { provide: DISCOVERED_MODULES, useValue: discovered },
        ModuleRegistryService,
        { provide: APP_GUARD, useClass: ModuleEnabledGuard },
      ],
      exports: [ModuleRegistryService],
    };
  }
}
