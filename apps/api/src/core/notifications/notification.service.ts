import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { PRISMA } from '../database/database.module.js';
import type { PrismaClient } from '../database/prisma-client.js';
import { JobQueue } from '../jobs/job-queue.service.js';
import { ModuleRegistryService } from '../modules/registry.service.js';

/** À qui diffuser une notification. Seuls les comptes actifs la reçoivent. */
export type Audience =
  | { kind: 'all' }
  /** Les utilisateurs dont un rôle porte cette permission (par exemple les éditeurs : `news.publish`). */
  | { kind: 'permission'; permission: string }
  | { kind: 'users'; userIds: string[] };

export interface NotificationInput {
  content: string;
  /** Adresse interne ouverte au clic. */
  link?: string;
  /** Utilisateur à ne pas notifier (l'auteur de l'action, par exemple). */
  exceptUserId?: string;
}

interface FanoutPayload extends NotificationInput {
  type: string;
  audience: Audience;
}

export const FANOUT_JOB = 'core.notifications.fanout';
const BATCH_SIZE = 500;

/**
 * Notifications (EF-05) : une ligne par destinataire. Un module déclare ses types dans son manifeste et les émet
 * ici ; le noyau ne connaît aucun module. La diffusion à beaucoup de destinataires passe par la file de tâches :
 * la requête qui publie une annonce n'attend pas l'écriture de centaines de lignes.
 */
@Injectable()
export class NotificationService implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(JobQueue) private readonly jobs: JobQueue,
    @Inject(ModuleRegistryService) private readonly registry: ModuleRegistryService,
  ) {}

  onModuleInit() {
    this.jobs.register(FANOUT_JOB, (payload: FanoutPayload) => this.fanout(payload));
  }

  private assertDeclared(type: string) {
    if (!this.registry.declaredNotificationTypes().has(type)) {
      throw new Error(`Type de notification non déclaré dans un manifeste : « ${type} ».`);
    }
  }

  /** Diffusion différée (file de tâches) : pour des audiences larges. */
  async broadcast(type: string, audience: Audience, input: NotificationInput): Promise<void> {
    this.assertDeclared(type);
    await this.jobs.enqueue(FANOUT_JOB, { type, audience, ...input } satisfies FanoutPayload);
  }

  /** Écriture immédiate pour quelques destinataires connus (l'auteur d'un refus, par exemple). */
  async notifyUsers(type: string, userIds: string[], input: NotificationInput): Promise<number> {
    this.assertDeclared(type);
    return this.insert(type, userIds, input);
  }

  private async insert(type: string, userIds: string[], input: NotificationInput): Promise<number> {
    const ids = [...new Set(userIds)].filter((id) => id !== input.exceptUserId);
    if (!ids.length) return 0;
    const active = await this.prisma.user.findMany({
      where: { id: { in: ids }, active: true },
      select: { id: true },
    });
    let written = 0;
    for (let i = 0; i < active.length; i += BATCH_SIZE) {
      const chunk = active.slice(i, i + BATCH_SIZE);
      const res = await this.prisma.notification.createMany({
        data: chunk.map((u) => ({ userId: u.id, type, content: input.content, link: input.link })),
      });
      written += res.count;
    }
    return written;
  }

  private async resolve(audience: Audience): Promise<string[]> {
    switch (audience.kind) {
      case 'users':
        return audience.userIds;
      case 'all':
        return (
          await this.prisma.user.findMany({ where: { active: true }, select: { id: true } })
        ).map((u) => u.id);
      case 'permission':
        return (
          await this.prisma.user.findMany({
            where: {
              active: true,
              roles: {
                some: { role: { permissions: { some: { permission: audience.permission } } } },
              },
            },
            select: { id: true },
          })
        ).map((u) => u.id);
    }
  }

  /** Gestionnaire de la tâche de diffusion. */
  async fanout(payload: FanoutPayload): Promise<void> {
    await this.insert(payload.type, await this.resolve(payload.audience), payload);
  }

  async list(userId: string, options: { unreadOnly: boolean; page: number; pageSize: number }) {
    const where = { userId, ...(options.unreadOnly ? { readAt: null } : {}) };
    const [total, unread, rows] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (options.page - 1) * options.pageSize,
        take: options.pageSize,
      }),
    ]);
    return {
      items: rows.map((n) => ({
        id: n.id,
        type: n.type,
        content: n.content,
        link: n.link,
        read: n.readAt !== null,
        createdAt: n.createdAt,
      })),
      total,
      unread,
      page: options.page,
      pageSize: options.pageSize,
    };
  }

  /** Marque une notification de cet utilisateur comme lue ; faux si elle n'existe pas ou n'est pas à lui. */
  async markRead(userId: string, id: string): Promise<boolean> {
    const owned = await this.prisma.notification.count({ where: { id, userId } });
    if (!owned) return false;
    await this.prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    return true;
  }

  async markAllRead(userId: string): Promise<number> {
    return (
      await this.prisma.notification.updateMany({
        where: { userId, readAt: null },
        data: { readAt: new Date() },
      })
    ).count;
  }
}
