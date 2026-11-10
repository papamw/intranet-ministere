import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../core/audit/audit.service.js';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { NotificationService } from '../../core/notifications/notification.service.js';
import type { ApplicationsIdea } from '../../generated/prisma/client.js';
import type { Actor, Meta } from './applications.service.js';

const STATUS_LABEL: Record<string, string> = {
  received: 'reçue',
  studying: 'en étude',
  accepted: 'acceptée',
  refused: 'refusée',
};

/** « Proposer une idée » (EF-55) : un agent propose, la DSSI répond. */
@Injectable()
export class IdeasService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
  ) {}

  private async view(rows: ApplicationsIdea[]) {
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.authorId))] } },
      select: { id: true, firstName: true, lastName: true },
    });
    const names = new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`]));
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      status: r.status,
      response: r.response,
      author: names.get(r.authorId) ?? null,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }

  async create(input: { title: string; description: string }, actor: Actor, meta: Meta) {
    const row = await this.prisma.applicationsIdea.create({
      data: { ...input, authorId: actor.id },
    });
    await this.audit.record({
      action: 'applications.idea_created',
      userId: actor.id,
      ipAddress: meta.ip,
      objectType: 'application_idea',
      objectId: row.id,
      details: { title: row.title },
    });
    await this.notifications.broadcast(
      'applications.idea',
      { kind: 'permission', permission: 'applications.manage' },
      {
        content: `Nouvelle idée d’application : « ${row.title} ».`,
        link: '/applications/idees',
        exceptUserId: actor.id,
      },
    );
    return (await this.view([row]))[0]!;
  }

  /** L'administrateur voit toutes les idées ; un agent, les siennes. */
  async list(actor: Actor, q: { status?: string; page: number; pageSize: number }) {
    const where = {
      ...(actor.manage ? {} : { authorId: actor.id }),
      ...(q.status ? { status: q.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.applicationsIdea.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.applicationsIdea.count({ where }),
    ]);
    return { items: await this.view(rows), total, page: q.page, pageSize: q.pageSize };
  }

  async answer(id: string, input: { status: string; response?: string }, actor: Actor, meta: Meta) {
    const existing = await this.prisma.applicationsIdea.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Idée introuvable.');
    const row = await this.prisma.applicationsIdea.update({
      where: { id },
      data: {
        status: input.status,
        response: input.response ?? existing.response,
        respondedById: actor.id,
      },
    });
    await this.audit.record({
      action: 'applications.idea_answered',
      userId: actor.id,
      ipAddress: meta.ip,
      objectType: 'application_idea',
      objectId: id,
      details: { title: row.title, status: row.status },
    });
    await this.notifications.notifyUsers('applications.idea-answered', [row.authorId], {
      content: `Votre idée « ${row.title} » est ${STATUS_LABEL[row.status] ?? row.status}.`,
      link: '/applications/idees',
    });
    return (await this.view([row]))[0]!;
  }
}
