import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { AuthedRequest } from '../auth/auth.types.js';
import { RequirePermission } from '../auth/decorators.js';
import { parseBody } from '../auth/schemas.js';
import { PRISMA } from '../database/database.module.js';
import type { PrismaClient } from '../database/prisma-client.js';
import { ModuleRegistryService } from './registry.service.js';
import { CORE_VERSION } from './version.js';

const updateSchema = z
  .object({
    enabled: z.boolean().optional(),
    /** Rôles destinataires ; liste vide = tous les agents. */
    audience: z
      .array(z.string().regex(/^[a-z][a-z-]*$/))
      .max(20)
      .optional(),
  })
  .strict()
  .refine((b) => b.enabled !== undefined || b.audience !== undefined, 'Rien à modifier');

@Controller('admin/modules')
@RequirePermission('core.modules.manage')
export class ModulesAdminController {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(ModuleRegistryService) private readonly registry: ModuleRegistryService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Liste des modules installés (EF-60) : nom, version, description, rôles destinataires, activation. */
  @Get()
  async list() {
    const states = [...(await this.registry.states()).values()].sort(
      (a, b) => a.order - b.order || a.id.localeCompare(b.id),
    );
    return { items: states, coreVersion: CORE_VERSION };
  }

  /** Active ou désactive un module, ou change ses rôles destinataires. Effet immédiat, sans redémarrage. */
  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(updateSchema, body);
    const module = await this.prisma.module.findUnique({ where: { code: id } });
    if (!module) throw new NotFoundException('Module inconnu.');
    const state = (await this.registry.states()).get(id);

    if (input.enabled !== undefined && input.enabled !== module.enabled) {
      if (!input.enabled && module.core)
        throw new ConflictException('Un module du noyau ne peut pas être désactivé.');
      if (input.enabled && (!module.installed || state?.comingSoon)) {
        throw new ConflictException(
          'Ce module n’est pas disponible : son code n’est pas installé.',
        );
      }
      await this.prisma.module.update({
        where: { id: module.id },
        data: { enabled: input.enabled },
      });
      await this.audit.record({
        action: input.enabled ? 'module.enabled' : 'module.disabled',
        userId: req.auth!.user.id,
        ipAddress: req.ip,
        objectType: 'module',
        objectId: id,
      });
    }

    if (input.audience) {
      const roles = await this.prisma.role.findMany({ where: { code: { in: input.audience } } });
      if (roles.length !== new Set(input.audience).size)
        throw new BadRequestException('Rôle inconnu dans la liste.');
      await this.prisma.$transaction([
        this.prisma.moduleRole.deleteMany({ where: { moduleId: module.id } }),
        this.prisma.moduleRole.createMany({
          data: roles.map((r) => ({ moduleId: module.id, roleId: r.id })),
        }),
      ]);
      await this.audit.record({
        action: 'module.audience_changed',
        userId: req.auth!.user.id,
        ipAddress: req.ip,
        objectType: 'module',
        objectId: id,
        details: { audience: input.audience },
      });
    }

    this.registry.invalidate();
    return (await this.registry.states()).get(id);
  }
}
