import { BadRequestException, Controller, Get, Inject, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { AuthedRequest } from '../auth/auth.types.js';
import { RequirePermission } from '../auth/decorators.js';
import { parseBody } from '../auth/schemas.js';
import { PRISMA } from '../database/database.module.js';
import type { PrismaClient } from '../database/prisma-client.js';
import { toCsv } from './csv.js';
import { pageOf } from './dto.js';
import { RateLimit } from '../security/rate-limit.js';

/** Plafond d'un export : au-delà, l'administrateur affine les filtres (dates, utilisateur, action). */
export const EXPORT_MAX_ROWS = 50_000;

const filterShape = {
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  userId: z.string().uuid().optional(),
  action: z.string().min(1).max(100).optional(),
};
const listSchema = z.object({
  ...filterShape,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
const exportSchema = z.object(filterShape);

type Filters = z.infer<typeof exportSchema>;
const whereOf = (q: Filters) => ({
  ...(q.userId ? { userId: q.userId } : {}),
  ...(q.action ? { action: q.action } : {}),
  ...(q.from || q.to
    ? { occurredAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } }
    : {}),
});

/** Consultation du journal d'audit (EF-06) : lecture seule, réservée aux administrateurs. */
@Controller('admin/audit')
@RequirePermission('core.audit.read')
export class AuditAdminController {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  @Get()
  async list(@Query() query: unknown) {
    const q = parseBody(listSchema, query);
    const where = whereOf(q);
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

  /**
   * Export CSV du journal filtré (EF-64). Mêmes filtres que la liste, sans pagination, plafonné. L'export est lui-même
   * tracé. Cellules neutralisées contre l'injection de formules ; jamais de mot de passe ni de jeton (ES-09), car le
   * journal n'en contient pas.
   */
  @RateLimit({ name: 'audit-export', max: 10, windowSeconds: 3600, by: 'account' })
  @Get('export')
  async export(@Query() query: unknown, @Req() req: AuthedRequest, @Res() res: Response) {
    const q = parseBody(exportSchema, query);
    const where = whereOf(q);
    const rows = await this.prisma.auditLog.findMany({
      where,
      include: { user: { select: { employeeNumber: true, firstName: true, lastName: true } } },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: EXPORT_MAX_ROWS + 1,
    });
    if (rows.length > EXPORT_MAX_ROWS) {
      throw new BadRequestException(
        `Plus de ${EXPORT_MAX_ROWS.toLocaleString('fr-FR')} lignes : affinez les filtres (dates, utilisateur, action).`,
      );
    }
    await this.audit.record({
      action: 'audit.exported',
      userId: req.auth!.user.id,
      ipAddress: req.ip,
      objectType: 'audit',
      details: {
        rows: rows.length,
        filters: {
          from: q.from?.toISOString() ?? null,
          to: q.to?.toISOString() ?? null,
          userId: q.userId ?? null,
          action: q.action ?? null,
        },
      },
    });
    const csv = toCsv([
      [
        'Date',
        'Matricule',
        'Utilisateur',
        'Action',
        'Objet',
        'Identifiant de l’objet',
        'Adresse IP',
        'Détails',
      ],
      ...rows.map((r) => [
        r.occurredAt.toISOString(),
        r.user?.employeeNumber ?? '',
        r.user ? `${r.user.firstName} ${r.user.lastName}` : '',
        r.action,
        r.objectType ?? '',
        r.objectId ?? '',
        r.ipAddress ?? '',
        r.details ? JSON.stringify(r.details) : '',
      ]),
    ]);
    res
      .set({
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="journal-audit-${new Date().toISOString().slice(0, 10)}.csv"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      })
      .send(csv);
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
