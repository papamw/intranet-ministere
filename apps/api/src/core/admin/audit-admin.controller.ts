import { Controller, Get, Inject, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequirePermission } from '../auth/decorators.js';
import { parseBody } from '../auth/schemas.js';
import { PRISMA } from '../database/database.module.js';
import type { PrismaClient } from '../database/prisma-client.js';
import { pageOf } from './dto.js';

const listSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  userId: z.string().uuid().optional(),
  action: z.string().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

/** Consultation du journal d'audit (EF-06) : lecture seule, réservée aux administrateurs. */
@Controller('admin/audit')
@RequirePermission('core.audit.read')
export class AuditAdminController {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  @Get()
  async list(@Query() query: unknown) {
    const q = parseBody(listSchema, query);
    const where = {
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.action ? { action: q.action } : {}),
      ...(q.from || q.to
        ? { occurredAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        include: {
          user: { select: { id: true, employeeNumber: true, firstName: true, lastName: true } },
        },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        ...pageOf(q.page, q.pageSize),
      }),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id,
        occurredAt: r.occurredAt,
        action: r.action,
        objectType: r.objectType,
        objectId: r.objectId,
        ipAddress: r.ipAddress,
        details: r.details,
        user: r.user,
      })),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  /** Actions présentes dans le journal, pour alimenter le filtre. */
  @Get('actions')
  async actions() {
    const rows = await this.prisma.auditLog.findMany({
      distinct: ['action'],
      select: { action: true },
      orderBy: { action: 'asc' },
    });
    return { items: rows.map((r) => r.action) };
  }
}
