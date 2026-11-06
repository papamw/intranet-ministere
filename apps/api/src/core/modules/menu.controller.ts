import { Controller, Get, Inject, Req } from '@nestjs/common';
import type { MenuResponse } from '@intranet/shared';
import type { AuthedRequest } from '../auth/auth.types.js';
import { AllowPasswordChange } from '../auth/decorators.js';
import { ModuleRegistryService } from './registry.service.js';

@Controller('menu')
export class MenuController {
  constructor(@Inject(ModuleRegistryService) private readonly registry: ModuleRegistryService) {}

  /**
   * Menu de l'utilisateur (EF-03) : modules installés et activés dont il est destinataire.
   * Les emplacements « bientôt disponible » restent affichés, désactivés. L'administrateur voit tout.
   */
  @Get()
  @AllowPasswordChange()
  async menu(@Req() req: AuthedRequest): Promise<MenuResponse> {
    const roles = req.auth!.roles;
    const isAdmin = roles.includes('admin');
    const items = [...(await this.registry.states()).values()]
      .filter((m) => m.installed && (m.enabled || m.comingSoon))
      .filter(
        (m) => isAdmin || m.audience.length === 0 || m.audience.some((r) => roles.includes(r)),
      )
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
      .map((m) => ({
        id: m.id,
        name: m.name,
        route: m.route,
        row: m.row,
        order: m.order,
        enabled: m.enabled && !m.comingSoon,
        comingSoon: m.comingSoon,
        core: m.core,
      }));
    return { items };
  }
}
