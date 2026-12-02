import { Controller, Get, Inject, Req } from '@nestjs/common';
import type { MenuResponse } from '@intranet/shared';
import type { AuthedRequest } from '../auth/auth.types.js';
import { AllowPasswordChange, OpenRead } from '../auth/decorators.js';
import { VISITOR_ROLE } from '../database/core-data.js';
import { ModuleRegistryService } from './registry.service.js';

@Controller('menu')
export class MenuController {
  constructor(@Inject(ModuleRegistryService) private readonly registry: ModuleRegistryService) {}

  /**
   * Menu de l'utilisateur (EF-03) : modules installés et activés dont il est destinataire.
   * Les emplacements « bientôt disponible » restent affichés, désactivés. L'administrateur voit tout.
   * Sans connexion (AD-11), le menu du rôle visiteur.
   */
  @Get()
  @AllowPasswordChange()
  @OpenRead()
  async menu(@Req() req: AuthedRequest): Promise<MenuResponse> {
    const roles = req.auth?.roles ?? [VISITOR_ROLE];
    const items = (await this.registry.visibleFor(roles)).map((m) => ({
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
