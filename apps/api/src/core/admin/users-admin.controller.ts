import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { AuthedRequest } from '../auth/auth.types.js';
import { RequirePermission } from '../auth/decorators.js';
import { MIN_PASSWORD_LENGTH, PasswordService } from '../auth/password.service.js';
import { parseBody } from '../auth/schemas.js';
import { SessionService } from '../auth/session.service.js';
import { PRISMA } from '../database/database.module.js';
import type { PrismaClient } from '../database/prisma-client.js';
import { USER_INCLUDE, pageOf, rethrowConflict, toUserDto } from './dto.js';

const text = (max: number) => z.string().trim().min(1, 'Champ requis').max(max);
const roleCodes = z
  .array(
    z
      .string()
      .regex(/^[a-z][a-z-]*$/)
      .refine((c) => c !== 'visitor', 'Le rôle visiteur ne s’attribue pas à un compte'),
  )
  .min(1, 'Au moins un rôle')
  .max(10);

const createSchema = z
  .object({
    employeeNumber: text(50),
    firstName: text(100),
    lastName: text(100),
    email: z.string().trim().toLowerCase().email('Courriel invalide').max(254),
    departmentId: z.string().uuid().nullable().optional(),
    roles: roleCodes,
    /** Facultatif : sinon un mot de passe provisoire aléatoire est généré. */
    password: z
      .string()
      .min(MIN_PASSWORD_LENGTH, `Au moins ${MIN_PASSWORD_LENGTH} caractères`)
      .max(128)
      .optional(),
  })
  .strict();

const updateSchema = z
  .object({
    firstName: text(100).optional(),
    lastName: text(100).optional(),
    email: z.string().trim().toLowerCase().email('Courriel invalide').max(254).optional(),
    departmentId: z.string().uuid().nullable().optional(),
    roles: roleCodes.optional(),
    active: z.boolean().optional(),
    /** Lève le blocage temporaire du compte. */
    unlock: z.literal(true).optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

const listSchema = z.object({
  query: z.string().trim().max(100).optional(),
  department: z.string().uuid().optional(),
  role: z
    .string()
    .regex(/^[a-z][a-z-]*$/)
    .optional(),
  active: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

/** Gestion des utilisateurs (EF-62) : création, modification, désactivation, réinitialisation du mot de passe. */
@Controller('admin/users')
@RequirePermission('core.users.manage')
export class UsersAdminController {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  @Get()
  async list(@Query() query: unknown) {
    const q = parseBody(listSchema, query);
    const where = {
      ...(q.query
        ? {
            OR: [
              { employeeNumber: { contains: q.query, mode: 'insensitive' as const } },
              { email: { contains: q.query, mode: 'insensitive' as const } },
              { firstName: { contains: q.query, mode: 'insensitive' as const } },
              { lastName: { contains: q.query, mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(q.department ? { departmentId: q.department } : {}),
      ...(q.role ? { roles: { some: { role: { code: q.role } } } } : {}),
      ...(q.active ? { active: q.active === 'true' } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: USER_INCLUDE,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
        ...pageOf(q.page, q.pageSize),
      }),
    ]);
    return { items: rows.map(toUserDto), total, page: q.page, pageSize: q.pageSize };
  }

  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: USER_INCLUDE });
    if (!user) throw new NotFoundException('Utilisateur inconnu.');
    return toUserDto(user);
  }

  /** Crée un compte. Le mot de passe provisoire n'est renvoyé qu'ici, une seule fois (EF-02). */
  @Post()
  async create(@Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(createSchema, body);
    const roles = await this.resolveRoles(input.roles);
    await this.assertDepartment(input.departmentId);

    const provisionalPassword = input.password ?? this.passwords.generateProvisional();
    let user;
    try {
      user = await this.prisma.user.create({
        data: {
          employeeNumber: input.employeeNumber,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          departmentId: input.departmentId ?? null,
          passwordHash: await this.passwords.hash(provisionalPassword),
          mustChangePassword: true,
          roles: { create: roles.map((r) => ({ roleId: r.id })) },
        },
        include: USER_INCLUDE,
      });
    } catch (e) {
      rethrowConflict(e);
    }
    await this.audit.record({
      action: 'user.created',
      userId: req.auth!.user.id,
      ipAddress: req.ip,
      objectType: 'user',
      objectId: user.id,
      details: { roles: input.roles, department: input.departmentId ?? null },
    });
    return { user: toUserDto(user), provisionalPassword };
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() req: AuthedRequest,
  ) {
    const input = parseBody(updateSchema, body);
    const actorId = req.auth!.user.id;
    const target = await this.prisma.user.findUnique({ where: { id }, include: USER_INCLUDE });
    if (!target) throw new NotFoundException('Utilisateur inconnu.');
    const before = toUserDto(target);

    const willBeActive = input.active ?? target.active;
    const nextRoles = input.roles ?? before.roles;
    const losesAdmin =
      before.roles.includes('admin') &&
      target.active &&
      (!willBeActive || !nextRoles.includes('admin'));
    if (
      id === actorId &&
      (input.active === false ||
        (input.roles && !nextRoles.includes('admin') && before.roles.includes('admin')))
    ) {
      throw new ConflictException(
        'Vous ne pouvez pas retirer vos propres droits d’administrateur ni désactiver votre compte.',
      );
    }
    if (losesAdmin) {
      const others = await this.prisma.user.count({
        where: { id: { not: id }, active: true, roles: { some: { role: { code: 'admin' } } } },
      });
      if (others === 0)
        throw new ConflictException('Il doit rester au moins un administrateur actif.');
    }

    const roles = input.roles ? await this.resolveRoles(input.roles) : undefined;
    if (input.departmentId !== undefined) await this.assertDepartment(input.departmentId);

    const data = {
      ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
      ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
      ...(input.email !== undefined ? { email: input.email } : {}),
      ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
      ...(input.active !== undefined ? { active: input.active } : {}),
      ...(input.unlock ? { lockedUntil: null, failedLoginAttempts: 0 } : {}),
    };
    try {
      await this.prisma.$transaction([
        this.prisma.user.update({ where: { id }, data }),
        ...(roles
          ? [
              this.prisma.userRole.deleteMany({ where: { userId: id } }),
              this.prisma.userRole.createMany({
                data: roles.map((r) => ({ userId: id, roleId: r.id })),
              }),
            ]
          : []),
      ]);
    } catch (e) {
      rethrowConflict(e);
    }

    const meta = { userId: actorId, ipAddress: req.ip, objectType: 'user', objectId: id };
    const fields = (['firstName', 'lastName', 'email', 'departmentId'] as const).filter(
      (f) => input[f] !== undefined,
    );
    if (fields.length)
      await this.audit.record({ ...meta, action: 'user.updated', details: { fields } });
    if (roles && JSON.stringify([...nextRoles].sort()) !== JSON.stringify(before.roles)) {
      await this.audit.record({
        ...meta,
        action: 'user.role_changed',
        details: { from: before.roles, to: [...nextRoles].sort() },
      });
    }
    if (input.active !== undefined && input.active !== target.active) {
      await this.audit.record({
        ...meta,
        action: input.active ? 'user.activated' : 'user.deactivated',
      });
      if (!input.active) await this.sessions.destroyAllForUser(id);
    }
    if (input.unlock) await this.audit.record({ ...meta, action: 'user.unlocked' });

    return toUserDto(
      await this.prisma.user.findUniqueOrThrow({ where: { id }, include: USER_INCLUDE }),
    );
  }

  /** Mot de passe oublié (EF-02) : nouveau mot de passe provisoire, sessions fermées, blocage levé. */
  @Post(':id/reset-password')
  @HttpCode(200)
  async resetPassword(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    if (id === req.auth!.user.id) {
      throw new ConflictException(
        'Pour votre propre compte, utilisez « Changer le mot de passe ».',
      );
    }
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('Utilisateur inconnu.');
    const provisionalPassword = this.passwords.generateProvisional();
    await this.prisma.user.update({
      where: { id },
      data: {
        passwordHash: await this.passwords.hash(provisionalPassword),
        mustChangePassword: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    await this.sessions.destroyAllForUser(id);
    await this.audit.record({
      action: 'user.password_reset',
      userId: req.auth!.user.id,
      ipAddress: req.ip,
      objectType: 'user',
      objectId: id,
    });
    return { provisionalPassword };
  }

  private async resolveRoles(codes: string[]) {
    const unique = [...new Set(codes)];
    const roles = await this.prisma.role.findMany({ where: { code: { in: unique } } });
    if (roles.length !== unique.length)
      throw new BadRequestException('Rôle inconnu dans la liste.');
    return roles;
  }

  private async assertDepartment(departmentId: string | null | undefined) {
    if (!departmentId) return;
    if (!(await this.prisma.department.findUnique({ where: { id: departmentId } }))) {
      throw new BadRequestException('Direction inconnue.');
    }
  }
}
