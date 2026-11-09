import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Put,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { AuthedRequest } from '../auth/auth.types.js';
import { RequirePermission } from '../auth/decorators.js';
import { parseBody } from '../auth/schemas.js';
import { CORE_PERMISSION_NAMES, isReadPermission, VISITOR_ROLE } from '../database/core-data.js';
import { PRISMA } from '../database/database.module.js';
import type { PrismaClient } from '../database/prisma-client.js';
import { ModuleRegistryService } from '../modules/registry.service.js';

const setSchema = z
  .object({
    permissions: z.array(z.string().regex(/^[a-z][a-z0-9-]*\.[a-z][a-z0-9.-]*$/)).max(200),
  })
  .strict();

/** Rôles et droits (EF-63) : les quatre rôles de la section 2 ; on ajuste leurs permissions, on n'en crée pas d'autres. */
@Controller('admin')
export class RolesAdminController {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(ModuleRegistryService) private readonly registry: ModuleRegistryService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Permissions connues : celles du noyau et celles que déclarent les modules installés. */
  private knownPermissions() {
    return [
      ...CORE_PERMISSION_NAMES.map((permission) => ({ permission, module: 'core' })),
      ...this.registry.declaredPermissions(),
    ].sort((a, b) => a.permission.localeCompare(b.permission));
  }

  @Get('roles')
  @RequirePermission('core.roles.manage')
  async roles() {
    const roles = await this.prisma.role.findMany({
      include: { permissions: true, _count: { select: { users: true } } },
      orderBy: { code: 'asc' },
    });
    const order = ['visitor', 'agent', 'contributor', 'editor', 'admin'];
    return {
      items: roles
        .map((r) => ({
          code: r.code,
          name: r.name,
          description: r.description,
          users: r._count.users,
          permissions: r.permissions.map((p) => p.permission).sort(),
        }))
        .sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code)),
    };
  }

  @Get('permissions')
  @RequirePermission('core.roles.manage')
  permissions() {
    return { items: this.knownPermissions() };
  }

  /** Remplace la liste des permissions d'un rôle. L'administrateur garde toujours les permissions du noyau (pas de verrouillage). */
  @Put('roles/:code/permissions')
  @RequirePermission('core.roles.manage')
  async setPermissions(
    @Param('code') code: string,
    @Body() body: unknown,
    @Req() req: AuthedRequest,
  ) {
    const { permissions } = parseBody(setSchema, body);
    const role = await this.prisma.role.findUnique({
      where: { code },
      include: { permissions: true },
    });
    if (!role) throw new NotFoundException('Rôle inconnu.');

    const wanted = [...new Set(permissions)].sort();
    const known = new Set(this.knownPermissions().map((p) => p.permission));
    const unknown = wanted.filter((p) => !known.has(p));
    if (unknown.length)
      throw new BadRequestException(`Permission inconnue : ${unknown.join(', ')}.`);
    if (code === VISITOR_ROLE) {
      const writes = wanted.filter((p) => !isReadPermission(p));
      if (writes.length) {
        throw new BadRequestException(
          `Le visiteur non connecté ne reçoit que des droits de lecture (refusé : ${writes.join(', ')}).`,
        );
      }
    }
    if (code === 'admin') {
      const missing = CORE_PERMISSION_NAMES.filter((p) => !wanted.includes(p));
      if (missing.length) {
        throw new ConflictException(
          `L’administrateur doit conserver les permissions du noyau (${missing.join(', ')}).`,
        );
      }
    }

    const current = role.permissions.map((p) => p.permission);
    const added = wanted.filter((p) => !current.includes(p));
    const removed = current.filter((p) => !wanted.includes(p)).sort();
    if (added.length || removed.length) {
      await this.prisma.$transaction([
        this.prisma.rolePermission.deleteMany({ where: { roleId: role.id } }),
        this.prisma.rolePermission.createMany({
          data: wanted.map((permission) => ({ roleId: role.id, permission })),
        }),
      ]);
      await this.audit.record({
        action: 'role.permissions_changed',
        userId: req.auth!.user.id,
        ipAddress: req.ip,
        objectType: 'role',
        objectId: code,
        details: { added, removed },
      });
    }
    return { code, permissions: wanted };
  }

  /** Directions, pour affecter un utilisateur (EF-62). */
  @Get('departments')
  @RequirePermission('core.users.manage')
  async departments() {
    return {
      items: await this.prisma.department.findMany({
        select: { id: true, code: true, name: true },
        orderBy: { name: 'asc' },
      }),
    };
  }
}
