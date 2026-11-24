import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuditService } from '../../core/audit/audit.service.js';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { FilesService, type StoredFileView } from '../../core/files/files.service.js';
import { HomeBlockRegistry } from '../../core/home/home-block.registry.js';
import {
  NotificationService,
  type Audience,
} from '../../core/notifications/notification.service.js';
import type { SupportAttachment, SupportTicket } from '../../generated/prisma/client.js';
import type { Category, Status, Urgency } from './schemas.js';

const OWNER = 'support';
export const MAX_ATTACHMENTS = 10;
export const MANAGE = 'support.manage';

export interface Actor {
  id: string;
  name: string;
  permissions: string[];
}
export interface Meta {
  ip?: string;
}
export interface ListQuery {
  scope: 'mine' | 'all';
  status?: Status;
  category?: Category;
  urgency?: Urgency;
  assignee?: string;
  page: number;
  pageSize: number;
}

const isManager = (a: Actor) => a.permissions.includes(MANAGE);
export const reference = (t: Pick<SupportTicket, 'number' | 'numberYear'>) =>
  `S-${t.numberYear}-${String(t.number).padStart(4, '0')}`;

/**
 * Support informatique (SUP-01 à SUP-09). Un agent ne voit que ses demandes ; un technicien (`support.manage`) voit
 * toutes les demandes. Une demande d'autrui répond 404 à un agent : son existence n'est pas révélée.
 */
@Injectable()
export class SupportService implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(HomeBlockRegistry) private readonly home: HomeBlockRegistry,
  ) {}

  onModuleInit() {
    this.files.registerOwner(OWNER, {
      scanned: (f) => this.onScanned(f),
      purged: (ids) => this.onPurged(ids),
    });
    this.home.registerAction('support', {
      id: 'new',
      label: 'Demander de l’aide',
      route: '/support/nouvelle',
      permission: 'support.create',
    });
    this.home.register('support', 'my-requests', (ctx) => this.myOpen(ctx.userId));
  }

  // ------------------------------------------------------------------ outils

  private async record(
    action: string,
    actor: Actor,
    meta: Meta,
    id: string,
    details?: Record<string, unknown>,
  ) {
    await this.audit.record({
      action: `support.${action}`,
      userId: actor.id,
      ipAddress: meta.ip,
      objectType: 'support',
      objectId: id,
      details,
    });
  }

  private async names(ids: string[]) {
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, firstName: true, lastName: true },
    });
    return new Map(users.map((u) => [u.id, u]));
  }

  private person(
    map: Map<string, { id: string; firstName: string; lastName: string }>,
    id: string | null,
  ) {
    const u = id ? map.get(id) : undefined;
    return u ? { id: u.id, firstName: u.firstName, lastName: u.lastName } : null;
  }

  private summary(t: SupportTicket, users: Awaited<ReturnType<SupportService['names']>>) {
    return {
      id: t.id,
      reference: reference(t),
      title: t.title,
      category: t.category as Category,
      urgency: t.urgency as Urgency,
      status: t.status as Status,
      requester: this.person(users, t.requesterId),
      assignee: this.person(users, t.assigneeId),
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    };
  }

  /** Charge une demande que l'appelant a le droit de voir ; sinon 404. */
  private async load(id: string, actor: Actor): Promise<SupportTicket> {
    const t = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!t || (t.requesterId !== actor.id && !isManager(actor))) {
      throw new NotFoundException('Demande introuvable.');
    }
    return t;
  }

  // ------------------------------------------------------------------ demandes

  async create(
    actor: Actor,
    input: { title: string; category: Category; description: string; urgency: Urgency },
    meta: Meta,
  ) {
    const year = new Date().getFullYear();
    const ticket = await this.prisma.$transaction(async (tx) => {
      const counter = await tx.supportCounter.upsert({
        where: { year },
        create: { year, last: 1 },
        update: { last: { increment: 1 } },
      });
      return tx.supportTicket.create({
        data: { ...input, number: counter.last, numberYear: year, requesterId: actor.id },
      });
    });
    await this.record('created', actor, meta, ticket.id, {
      reference: reference(ticket),
      category: input.category,
      urgency: input.urgency,
    });
    await this.notifications.broadcast(
      'support.created',
      { kind: 'permission', permission: MANAGE },
      {
        content: `Nouvelle demande ${reference(ticket)}${input.urgency === 'high' ? ' (urgence haute)' : ''} : « ${ticket.title} », par ${actor.name}.`,
        link: `/support/${ticket.id}`,
        exceptUserId: actor.id,
      },
    );
    return this.detail(ticket.id, actor, meta, false);
  }

  async list(actor: Actor, q: ListQuery) {
    if (q.scope === 'all' && !isManager(actor)) {
      throw new ForbiddenException('Vous n’avez pas le droit de voir toutes les demandes.');
    }
    const where: Record<string, unknown> = {};
    if (q.scope === 'mine') where.requesterId = actor.id;
    if (q.status) where.status = q.status;
    if (q.category) where.category = q.category;
    if (q.urgency) where.urgency = q.urgency;
    if (q.scope === 'all' && q.assignee) {
      where.assigneeId = q.assignee === 'none' ? null : q.assignee === 'me' ? actor.id : q.assignee;
    }
    const [total, rows] = await Promise.all([
      this.prisma.supportTicket.count({ where }),
      this.prisma.supportTicket.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    const users = await this.names(
      rows.flatMap((t) => [t.requesterId, t.assigneeId ?? t.requesterId]),
    );
    return {
      items: rows.map((t) => this.summary(t, users)),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  /** Techniciens attribuables : utilisateurs actifs dont un rôle porte `support.manage`. */
  async assignees(actor: Actor) {
    if (!isManager(actor)) throw new ForbiddenException('Réservé aux techniciens.');
    const users = await this.prisma.user.findMany({
      where: {
        active: true,
        roles: { some: { role: { permissions: { some: { permission: MANAGE } } } } },
      },
      select: { id: true, firstName: true, lastName: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });
    return { items: users };
  }

  async detail(id: string, actor: Actor, meta: Meta, audited = true) {
    const t = await this.load(id, actor);
    const manager = isManager(actor);
    if (audited && manager && t.requesterId !== actor.id) {
      await this.record('viewed', actor, meta, id, { reference: reference(t) });
    }
    const [messages, attachments] = await Promise.all([
      this.prisma.supportMessage.findMany({
        where: { ticketId: id, ...(manager ? {} : { internal: false }) },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.supportAttachment.findMany({
        where: { ticketId: id },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const users = await this.names([
      t.requesterId,
      ...(t.assigneeId ? [t.assigneeId] : []),
      ...messages.map((m) => m.authorId),
    ]);
    return {
      ...this.summary(t, users),
      description: t.description,
      resolvedAt: t.resolvedAt?.toISOString() ?? null,
      closedAt: t.closedAt?.toISOString() ?? null,
      messages: messages.map((m) => ({
        id: m.id,
        author: this.person(users, m.authorId),
        body: m.body,
        internal: m.internal,
        createdAt: m.createdAt.toISOString(),
      })),
      attachments: attachments.map((a) => ({
        id: a.id,
        name: a.name,
        extension: a.extension,
        size: Number(a.sizeBytes),
        scanStatus: a.scanStatus,
      })),
      abilities: {
        reply: t.status !== 'closed' || t.requesterId === actor.id,
        close: t.status !== 'closed',
        manage: manager,
      },
    };
  }

  // ------------------------------------------------------------------ fil de discussion

  async reply(id: string, actor: Actor, input: { body: string; internal: boolean }, meta: Meta) {
    const t = await this.load(id, actor);
    const manager = isManager(actor);
    const isRequester = t.requesterId === actor.id;
    if (input.internal && !manager) {
      throw new ForbiddenException('Seul un technicien peut écrire une note interne.');
    }
    if (t.status === 'closed' && !(isRequester && !input.internal)) {
      throw new ConflictException(
        'Cette demande est fermée : son auteur peut la rouvrir en répondant.',
      );
    }

    let next: Status = t.status as Status;
    if (!input.internal) {
      if (isRequester && ['waiting_requester', 'resolved', 'closed'].includes(t.status))
        next = 'in_progress';
      else if (manager && !isRequester && t.status === 'new') next = 'in_progress';
    }
    await this.prisma.$transaction([
      this.prisma.supportMessage.create({
        data: { ticketId: id, authorId: actor.id, body: input.body, internal: input.internal },
      }),
      this.prisma.supportTicket.update({
        where: { id },
        data: {
          status: next,
          ...(next !== t.status ? { resolvedAt: null, closedAt: null } : {}),
          updatedAt: new Date(),
        },
      }),
    ]);
    await this.record(input.internal ? 'note_added' : 'replied', actor, meta, id, {
      reference: reference(t),
      ...(next !== t.status ? { status: next } : {}),
    });

    if (!input.internal) {
      const link = `/support/${id}`;
      if (isRequester) {
        const audience: Audience = t.assigneeId
          ? { kind: 'users', userIds: [t.assigneeId] }
          : { kind: 'permission', permission: MANAGE };
        await this.notifications.broadcast('support.replied', audience, {
          content: `${actor.name} a répondu à la demande ${reference(t)}.`,
          link,
          exceptUserId: actor.id,
        });
      } else {
        await this.notifications.notifyUsers('support.replied', [t.requesterId], {
          content: `Réponse de la DSSI à votre demande ${reference(t)}.`,
          link,
        });
      }
    }
    return this.detail(id, actor, meta, false);
  }

  // ------------------------------------------------------------------ attribution et statut

  async assign(id: string, actor: Actor, assigneeId: string | null, meta: Meta) {
    if (!isManager(actor)) throw new ForbiddenException('Réservé aux techniciens.');
    const t = await this.load(id, actor);
    if (assigneeId) {
      const ok = await this.prisma.user.findFirst({
        where: {
          id: assigneeId,
          active: true,
          roles: { some: { role: { permissions: { some: { permission: MANAGE } } } } },
        },
        select: { id: true },
      });
      if (!ok)
        throw new BadRequestException(
          'Ce technicien n’existe pas ou ne peut pas traiter les demandes.',
        );
    }
    if (t.status === 'closed') throw new ConflictException('Cette demande est fermée.');
    const status: Status = assigneeId && t.status === 'new' ? 'in_progress' : (t.status as Status);
    await this.prisma.supportTicket.update({ where: { id }, data: { assigneeId, status } });
    await this.record(assigneeId ? 'assigned' : 'unassigned', actor, meta, id, {
      reference: reference(t),
      assigneeId,
    });
    if (assigneeId && assigneeId !== actor.id) {
      await this.notifications.notifyUsers('support.assigned', [assigneeId], {
        content: `La demande ${reference(t)} vous est attribuée : « ${t.title} ».`,
        link: `/support/${id}`,
      });
    }
    return this.detail(id, actor, meta, false);
  }

  async setStatus(id: string, actor: Actor, status: Status, meta: Meta) {
    const t = await this.load(id, actor);
    const manager = isManager(actor);
    if (!manager) {
      // Le demandeur ne peut que fermer sa propre demande.
      if (status !== 'closed') {
        throw new ForbiddenException('Vous pouvez seulement fermer votre demande.');
      }
    }
    if (t.status === status) throw new ConflictException('La demande a déjà ce statut.');
    const now = new Date();
    await this.prisma.supportTicket.update({
      where: { id },
      data: {
        status,
        resolvedAt: status === 'resolved' ? now : status === 'closed' ? t.resolvedAt : null,
        closedAt: status === 'closed' ? now : null,
      },
    });
    await this.record('status_changed', actor, meta, id, {
      reference: reference(t),
      from: t.status,
      to: status,
    });
    if (t.requesterId !== actor.id) {
      const label: Record<Status, string> = {
        new: 'nouvelle',
        in_progress: 'en cours de traitement',
        waiting_requester: 'en attente de votre réponse',
        resolved: 'résolue',
        closed: 'fermée',
      };
      await this.notifications.notifyUsers('support.status', [t.requesterId], {
        content: `Votre demande ${reference(t)} est ${label[status]}.`,
        link: `/support/${id}`,
      });
    }
    return this.detail(id, actor, meta, false);
  }

  // ------------------------------------------------------------------ pièces jointes

  async addAttachment(id: string, req: Request, actor: Actor, meta: Meta) {
    const t = await this.load(id, actor);
    if (t.status === 'closed') throw new ConflictException('Cette demande est fermée.');
    const count = await this.prisma.supportAttachment.count({ where: { ticketId: id } });
    if (count >= MAX_ATTACHMENTS) {
      throw new BadRequestException(
        `Une demande accepte au plus ${MAX_ATTACHMENTS} pièces jointes.`,
      );
    }
    const received = await this.files.receive(req, { ownerModule: OWNER, uploadedById: actor.id });
    const file = received.file;
    try {
      const created = await this.prisma.supportAttachment.create({
        data: {
          ticketId: id,
          storedFileId: file.id,
          name: file.name,
          extension: file.extension,
          sizeBytes: BigInt(file.size),
          scanStatus: file.scanStatus,
        },
      });
      await this.record('attachment_added', actor, meta, id, { name: file.name });
      return this.attachmentView(created);
    } catch (e) {
      await this.files.remove(file.id);
      throw e;
    }
  }

  private attachmentView(a: SupportAttachment) {
    return {
      id: a.id,
      name: a.name,
      extension: a.extension,
      size: Number(a.sizeBytes),
      scanStatus: a.scanStatus,
    };
  }

  async downloadAttachment(
    id: string,
    attachmentId: string,
    res: Response,
    actor: Actor,
    meta: Meta,
  ) {
    await this.load(id, actor);
    const a = await this.prisma.supportAttachment.findFirst({
      where: { id: attachmentId, ticketId: id },
    });
    // Un fichier non analysé ou infecté n'est servi à personne (EF-34).
    if (!a || a.scanStatus !== 'clean') throw new NotFoundException('Fichier introuvable.');
    await this.files.send(res, a.storedFileId, a.name);
    await this.record('attachment_downloaded', actor, meta, id, { name: a.name });
  }

  async onScanned(stored: StoredFileView) {
    const a = await this.prisma.supportAttachment.findUnique({
      where: { storedFileId: stored.id },
    });
    if (!a) return;
    await this.prisma.supportAttachment.update({
      where: { id: a.id },
      data: { scanStatus: stored.scanStatus },
    });
    if (stored.scanStatus === 'infected') {
      await this.notifications.notifyUsers('support.quarantined', [stored.uploadedById], {
        content: `Votre fichier « ${a.name} » a été mis en quarantaine : l’analyse antivirus a détecté une menace. Il n’est pas joint à la demande.`,
        link: `/support/${a.ticketId}`,
      });
    }
  }

  async onPurged(storedIds: string[]) {
    await this.prisma.supportAttachment.deleteMany({ where: { storedFileId: { in: storedIds } } });
  }

  // ------------------------------------------------------------------ accueil (SUP-07)

  /** « Mes demandes en cours » : les demandes ouvertes de l'utilisateur ; rien pour un visiteur. */
  async myOpen(userId: string | null) {
    if (!userId) return null;
    const where = { requesterId: userId, status: { not: 'closed' as const } };
    const [count, rows] = await Promise.all([
      this.prisma.supportTicket.count({ where }),
      this.prisma.supportTicket.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 3 }),
    ]);
    return {
      count,
      items: rows.map((t) => ({
        id: t.id,
        reference: reference(t),
        title: t.title,
        status: t.status,
        updatedAt: t.updatedAt.toISOString(),
      })),
    };
  }
}
