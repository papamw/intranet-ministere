import { Body, Controller, Delete, Get, Inject, Put, Req } from '@nestjs/common';
import { z } from 'zod';
import type { AuthedRequest } from '../../core/auth/auth.types.js';
import { RequirePermission } from '../../core/auth/decorators.js';
import { parseBody } from '../../core/auth/schemas.js';
import { HomeService } from './home.service.js';

const quickLinksSchema = z
  .object({ moduleIds: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/)).max(20) })
  .strict();

@Controller('home')
export class HomeController {
  constructor(@Inject(HomeService) private readonly home: HomeService) {}

  /** Page d'accueil de l'utilisateur : salutation, accès rapides, blocs des modules actifs. */
  @Get()
  @RequirePermission('home.read')
  get(@Req() req: AuthedRequest) {
    const { user, roles, permissions } = req.auth!;
    return this.home.home({ userId: user.id, firstName: user.firstName, roles, permissions });
  }

  @Get('quick-links')
  @RequirePermission('home.manage')
  quickLinks(@Req() req: AuthedRequest) {
    return this.home.quickLinksConfig(req.auth!.roles);
  }

  @Put('quick-links')
  @RequirePermission('home.manage')
  setQuickLinks(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.home.setQuickLinks(
      parseBody(quickLinksSchema, body).moduleIds,
      req.auth!.roles,
      req.auth!.user.id,
      req.ip,
    );
  }

  /** Rétablit l'ordre par défaut des accès rapides. */
  @Delete('quick-links')
  @RequirePermission('home.manage')
  resetQuickLinks(@Req() req: AuthedRequest) {
    return this.home.resetQuickLinks(req.auth!.roles, req.auth!.user.id, req.ip);
  }
}
