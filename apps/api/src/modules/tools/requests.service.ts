import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../core/audit/audit.service.js';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { NotificationService } from '../../core/notifications/notification.service.js';
import type { ToolsRequest } from '../../generated/prisma/client.js';
import type { Actor, Meta } from './tools.service.js';

const STATUS_LABEL: Record<string, string> = {
  received: 'reçue',
  studying: 'en étude',
  accepted: 'acceptée',
  refused: 'refusée',
};

/** Demandes de logiciel (EF-45) : un agent propose, la DSSI change le statut et répond. */
@Injectable()
export class RequestsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
  ) {}

  private async view(rows: ToolsRequest[]) {
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.requesterId))] } },
      select: { id: true, firstName: true, lastName: true },
    });
    const names = new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`]));
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      justification: r.justification,
      status: r.status,
      response: r.response,
      requester: names.get(r.requesterId) ?? null,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }

  async create(input: { title: string; justification: string }, actor: Actor, meta: Meta) {
    const row = await this.prisma.toolsRequest.create({
      data: { ...input, requesterId: actor.id },
    });
    await this.audit.record({
      action: 'tools.request_created',
      userId: actor.id,
      ipAddress: meta.ip,
      objectType: 'tool_request',
      objectId: row.id,
      details: { title: row.title },
    });
    await this.notifications.broadcast(
      'tools.requested',
      { kind: 'permission', permission: 'tools.manage' },
      {
        content: `Nouvelle demande de logiciel : « ${row.title} ».`,
        link: '/outils/demandes',
        exceptUserId: actor.id,
      },
    );
    return (await this.view([row]))[0]!;
  }

  /** L'administrateur voit toutes les demandes ; un agent, seulement les siennes. */
  async list(actor: Actor, q: { status?: string; page: number; pageSize: number }) {
    const where = {
      ...(actor.manage ? {} : { requesterId: actor.id }),
      ...(q.status ? { status: q.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.toolsRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.toolsRequest.count({ where }),
    ]);
    return { items: await this.view(rows), total, page: q.page, pageSize: q.pageSize };
  }

  async answer(id: string, input: { status: string; response?: string }, actor: Actor, meta: Meta) {
    const existing = await this.prisma.toolsRequest.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Demande introuvable.');
    const row = await this.prisma.toolsRequest.update({
      where: { id },
      data: {
        status: input.status,
        response: input.response ?? existing.response,
        respondedById: actor.id,
      },
    });
    await this.audit.record({
      action: 'tools.request-answered',
      userId: actor.id,
      ipAddress: meta.ip,
      objectType: 'tool_request',
      objectId: id,
      details: { title: row.title, status: row.status },
    });
    await this.notifications.notifyUsers('tools.request-answered', [row.requesterId], {
      content: `Votre demande « ${row.title} » est ${STATUS_LABEL[row.status] ?? row.status}.`,
      link: '/outils/demandes',
    });
    return (await this.view([row]))[0]!;
  }
}
