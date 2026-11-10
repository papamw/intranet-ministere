import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { AuditService } from '../../core/audit/audit.service.js';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { JobQueue } from '../../core/jobs/job-queue.service.js';
import { HomeBlockRegistry } from '../../core/home/home-block.registry.js';
import { JobRunner } from '../../core/jobs/job-runner.service.js';
import { NotificationService } from '../../core/notifications/notification.service.js';
import type { NewsPost } from '../../generated/prisma/client.js';
import type { Request, Response } from 'express';
import { AttachmentsService, type AttachmentRole } from './attachments.service.js';
import { CategoriesService } from './categories.service.js';
import { EventsService } from './events.service.js';
import { excerptOf, sanitizeBody, toPlainText } from './sanitize.js';
import { abilities, check, isLockedNote, type Action, type NewsStatus } from './workflow.js';

export interface Actor {
  id: string;
  name: string;
  permissions: string[];
}
export interface Meta {
  ip?: string;
}

export const RELEASE_JOB = 'news.release';
export const ARCHIVE_JOB = 'news.archive-expired';

const FORBIDDEN: Record<Action, string> = {
  edit: 'Vous ne pouvez pas modifier cette publication.',
  submit: 'Seul l’auteur peut soumettre sa publication à validation.',
  withdraw: 'Seul l’auteur peut retirer sa soumission.',
  publish:
    'Vous ne pouvez pas valider votre propre publication : un autre éditeur doit la publier.',
  reject: 'Vous ne pouvez pas refuser votre propre publication : un autre éditeur doit la traiter.',
  archive: 'Vous n’avez pas le droit d’archiver une publication.',
  restore: 'Vous n’avez pas le droit de restaurer une publication.',
  pin: 'Vous n’avez pas le droit d’épingler une publication.',
  correct: 'Vous n’avez pas le droit de corriger une publication publiée.',
  delete: 'Vous ne pouvez pas supprimer cette publication.',
};
const CONFLICT: Record<Action, string> = {
  edit: 'Cette publication n’est plus modifiable dans son état actuel. Une note de service publiée se corrige en créant une nouvelle version.',
  submit: 'Seul un brouillon ou une publication refusée peut être soumis.',
  withdraw: 'Seule une publication soumise peut être retirée.',
  publish: 'Seule une publication soumise peut être publiée.',
  reject: 'Seule une publication soumise peut être refusée.',
  archive: 'Seule une publication publiée peut être archivée.',
  restore:
    'Seule une publication archivée (et non remplacée par une nouvelle version) peut être restaurée.',
  pin: 'Seule une publication publiée peut être épinglée.',
  correct: 'Seule la dernière version d’une publication publiée peut être corrigée.',
  delete: 'Seul un brouillon ou une publication refusée peut être supprimé.',
};

type Hydrated = {
  authors: Map<string, { id: string; firstName: string; lastName: string }>;
  categories: Map<string, { id: string; name: string; numbered: boolean }>;
};

const reference = (p: Pick<NewsPost, 'number' | 'numberYear' | 'version'>) =>
  p.number === null
    ? null
    : `N° ${p.number}/${p.numberYear}${p.version > 1 ? ` — version ${p.version}` : ''}`;

const isPublic = (
  p: Pick<NewsPost, 'status' | 'publishAt' | 'expiresAt' | 'supersededById'>,
  now: Date,
) =>
  (p.status === 'published' &&
    p.publishAt !== null &&
    p.publishAt <= now &&
    (p.expiresAt === null || p.expiresAt > now)) ||
  (p.status === 'archived' && p.supersededById !== null); // ancienne version d'une note : reste consultable

const publicWhere = (now: Date) => ({
  status: 'published' as const,
  publishAt: { lte: now },
  OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
});

@Injectable()
export class NewsService implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(JobQueue) private readonly jobs: JobQueue,
    @Inject(JobRunner) private readonly runner: JobRunner,
    @Inject(CategoriesService) private readonly categories: CategoriesService,
    @Inject(HomeBlockRegistry) private readonly home: HomeBlockRegistry,
    @Inject(EventsService) private readonly events: EventsService,
    @Inject(AttachmentsService) private readonly attachments: AttachmentsService,
  ) {}

  onModuleInit() {
    this.jobs.register(RELEASE_JOB, async () => void (await this.releaseDue()));
    this.jobs.register(ARCHIVE_JOB, async () => void (await this.archiveExpired()));
    this.runner.every(RELEASE_JOB, 30_000);
    this.runner.every(ARCHIVE_JOB, 10 * 60_000);
    // Blocs de l'accueil déclarés dans le manifeste (EF-10, EF-12, EF-13).
    this.home.registerAction('news', {
      id: 'publish',
      label: 'Publier une actualité',
      route: '/actualites/nouvelle',
      permission: 'news.submit',
    });
    this.home.register('news', 'pinned', () => this.pinned());
    this.home.register('news', 'recent-news', () => this.recent(5));
    this.home.register('news', 'agenda', () => this.events.upcoming(5));
  }

  // ------------------------------------------------------------------ présentation

  private async hydrate(posts: NewsPost[]): Promise<Hydrated> {
    const [users, cats] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: [...new Set(posts.map((p) => p.authorId))] } },
        select: { id: true, firstName: true, lastName: true },
      }),
      this.prisma.category.findMany({
        where: { id: { in: [...new Set(posts.map((p) => p.categoryId))] } },
        select: { id: true, name: true, numbered: true },
      }),
    ]);
    return {
      authors: new Map(users.map((u) => [u.id, u])),
      categories: new Map(cats.map((c) => [c.id, c])),
    };
  }

  private summary(p: NewsPost, h: Hydrated) {
    const now = new Date();
    return {
      id: p.id,
      title: p.title,
      excerpt: excerptOf(p.bodyText),
      category: h.categories.get(p.categoryId) ?? null,
      author: h.authors.get(p.authorId) ?? null,
      status: p.status as NewsStatus,
      pinned: p.pinned,
      publishedAt: p.publishAt,
      scheduled: p.status === 'published' && p.publishAt !== null && p.publishAt > now,
      expiresAt: p.expiresAt,
      reference: reference(p),
      version: p.version,
      submittedAt: p.submittedAt,
      updatedAt: p.updatedAt,
    };
  }

  private async detail(p: NewsPost, actor: Actor) {
    const h = await this.hydrate([p]);
    const category = h.categories.get(p.categoryId) ?? {
      id: p.categoryId,
      name: '',
      numbered: false,
    };
    const now = new Date();
    const versions =
      p.number === null
        ? []
        : (
            await this.prisma.newsPost.findMany({
              where: { numberYear: p.numberYear, number: p.number },
              orderBy: { version: 'asc' },
            })
          )
            .filter(
              (v) =>
                isPublic(v, now) ||
                v.id === p.id ||
                this.isEditor(actor) ||
                v.authorId === actor.id,
            )
            .map((v) => ({ id: v.id, version: v.version, status: v.status as NewsStatus }));
    return {
      ...this.summary(p, h),
      // Assaini à l'affichage aussi : ce qui est stocké n'est jamais servi tel quel (ES-04).
      body: sanitizeBody(p.body),
      rejectionReason: p.rejectionReason,
      supersededById: p.supersededById,
      supersedesId: p.supersedesId,
      ...(await this.attachments.forPost(p.id, p.authorId === actor.id || this.isEditor(actor))),
      locked: isLockedNote({ post: p, category }),
      versions,
      abilities: abilities({
        post: {
          status: p.status as NewsStatus,
          authorId: p.authorId,
          number: p.number,
          supersededById: p.supersededById,
        },
        category,
        actor,
      }),
    };
  }

  private isEditor = (a: Actor) => a.permissions.includes('news.publish');

  private async page(where: object, order: object[], q: { page: number; pageSize: number }) {
    const [total, rows] = await Promise.all([
      this.prisma.newsPost.count({ where }),
      this.prisma.newsPost.findMany({
        where,
        orderBy: order,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    const h = await this.hydrate(rows);
    return {
      items: rows.map((p) => this.summary(p, h)),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  // ------------------------------------------------------------------ lecture

  /** Publications visibles par tous : publiées, date de publication échue, non expirées (EF-20). */
  list(q: { category?: string; page: number; pageSize: number }) {
    return this.page(
      { ...publicWhere(new Date()), ...(q.category ? { categoryId: q.category } : {}) },
      [{ publishAt: 'desc' }, { id: 'desc' }],
      q,
    );
  }

  /** Les publications de l'auteur, quel que soit leur état. */
  mine(actor: Actor, q: { status?: NewsStatus; page: number; pageSize: number }) {
    return this.page(
      { authorId: actor.id, ...(q.status ? { status: q.status } : {}) },
      [{ updatedAt: 'desc' }, { id: 'desc' }],
      q,
    );
  }

  /** File des éditeurs : par défaut les publications à valider, les plus anciennes d'abord. */
  moderation(q: { status: NewsStatus; category?: string; page: number; pageSize: number }) {
    return this.page(
      { status: q.status, ...(q.category ? { categoryId: q.category } : {}) },
      q.status === 'submitted'
        ? [{ submittedAt: 'asc' }, { id: 'asc' }]
        : [{ updatedAt: 'desc' }, { id: 'desc' }],
      q,
    );
  }

  async get(id: string, actor: Actor) {
    const post = await this.prisma.newsPost.findUnique({ where: { id } });
    if (!post || !this.canView(post, actor))
      throw new NotFoundException('Publication introuvable.');
    return this.detail(post, actor);
  }

  private canView(p: NewsPost, actor: Actor) {
    return p.authorId === actor.id || this.isEditor(actor) || isPublic(p, new Date());
  }

  /** L'annonce épinglée « à la une » de l'accueil (EF-10), si elle est visible. */
  async pinned() {
    const post = await this.prisma.newsPost.findFirst({
      where: { pinned: true, ...publicWhere(new Date()) },
      orderBy: { publishAt: 'desc' },
    });
    return post ? this.summary(post, await this.hydrate([post])) : null;
  }

  async recent(limit = 5) {
    return (await this.list({ page: 1, pageSize: limit })).items;
  }

  // ------------------------------------------------------------------ écriture

  private async load(id: string, actor: Actor) {
    const post = await this.prisma.newsPost.findUnique({ where: { id } });
    if (!post || !this.canView(post, actor))
      throw new NotFoundException('Publication introuvable.');
    const category = (await this.prisma.category.findUnique({
      where: { id: post.categoryId },
    })) ?? { id: post.categoryId, name: '', numbered: false };
    return {
      post,
      category,
      ctx: {
        post: {
          status: post.status as NewsStatus,
          authorId: post.authorId,
          number: post.number,
          supersededById: post.supersededById,
        },
        category,
        actor,
      },
    };
  }

  private enforce(action: Action, ctx: Parameters<typeof check>[1]) {
    const verdict = check(action, ctx);
    if (verdict === 'forbidden') throw new ForbiddenException(FORBIDDEN[action]);
    if (verdict === 'conflict') throw new ConflictException(CONFLICT[action]);
  }

  private async record(
    action: string,
    actor: Actor,
    meta: Meta,
    id: string,
    details?: Record<string, unknown>,
  ) {
    await this.audit.record({
      action: `news.${action}`,
      userId: actor.id,
      ipAddress: meta.ip,
      objectType: 'news',
      objectId: id,
      details,
    });
  }

  private cleanBody(html: string) {
    const body = sanitizeBody(html);
    const bodyText = toPlainText(body);
    if (!bodyText)
      throw new BadRequestException({
        statusCode: 400,
        message: 'Données invalides',
        errors: [{ field: 'body', message: 'Le texte est vide' }],
      });
    return { body, bodyText };
  }

  private async assertCategory(id: string) {
    if (!(await this.categories.find(id)))
      throw new BadRequestException({
        statusCode: 400,
        message: 'Données invalides',
        errors: [{ field: 'categoryId', message: 'Catégorie inconnue' }],
      });
  }

  private assertFuture(date: Date | null | undefined, field: string) {
    if (date && date.getTime() <= Date.now()) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'Données invalides',
        errors: [{ field, message: 'La date doit être dans le futur' }],
      });
    }
  }

  async create(
    input: { title: string; body: string; categoryId: string; expiresAt?: Date | null },
    actor: Actor,
    meta: Meta,
  ) {
    await this.assertCategory(input.categoryId);
    this.assertFuture(input.expiresAt, 'expiresAt');
    const post = await this.prisma.newsPost.create({
      data: {
        title: input.title,
        ...this.cleanBody(input.body),
        categoryId: input.categoryId,
        authorId: actor.id,
        expiresAt: input.expiresAt ?? null,
      },
    });
    await this.record('created', actor, meta, post.id, { category: input.categoryId });
    return this.detail(post, actor);
  }

  async update(
    id: string,
    input: { title?: string; body?: string; categoryId?: string; expiresAt?: Date | null },
    actor: Actor,
    meta: Meta,
  ) {
    const { post, ctx } = await this.load(id, actor);
    this.enforce('edit', ctx);
    if (input.categoryId) await this.assertCategory(input.categoryId);
    if (input.expiresAt !== undefined) this.assertFuture(input.expiresAt, 'expiresAt');
    const updated = await this.prisma.newsPost.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.body !== undefined ? this.cleanBody(input.body) : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
        // Un texte refusé, une fois corrigé, redevient un brouillon prêt à être soumis de nouveau.
        ...(post.status === 'rejected' ? { status: 'draft' as const } : {}),
      },
    });
    await this.record('updated', actor, meta, id, { fields: Object.keys(input) });
    return this.detail(updated, actor);
  }

  async submit(id: string, actor: Actor, meta: Meta) {
    const { post, ctx } = await this.load(id, actor);
    this.enforce('submit', ctx);
    const updated = await this.prisma.newsPost.update({
      where: { id },
      data: {
        status: 'submitted',
        submittedAt: new Date(),
        rejectionReason: null,
        reviewedById: null,
      },
    });
    await this.record('submitted', actor, meta, id);
    // Aux éditeurs, sauf l'auteur (EF-05).
    await this.notifications.broadcast(
      'news.submitted',
      { kind: 'permission', permission: 'news.publish' },
      {
        content: `« ${post.title} » est soumise à validation par ${actor.name}.`,
        link: `/actualites/${id}`,
        exceptUserId: actor.id,
      },
    );
    return this.detail(updated, actor);
  }

  async withdraw(id: string, actor: Actor, meta: Meta) {
    const { ctx } = await this.load(id, actor);
    this.enforce('withdraw', ctx);
    const updated = await this.prisma.newsPost.update({
      where: { id },
      data: { status: 'draft', submittedAt: null },
    });
    await this.record('withdrawn', actor, meta, id);
    return this.detail(updated, actor);
  }

  /** Publie (ou programme) une publication soumise ; l'éditeur ne peut pas être l'auteur (EF-23). */
  async publish(
    id: string,
    input: { publishAt?: Date; pinned?: boolean; expiresAt?: Date | null },
    actor: Actor,
    meta: Meta,
  ) {
    const { post, category, ctx } = await this.load(id, actor);
    this.enforce('publish', ctx);
    const now = new Date();
    const publishAt = input.publishAt && input.publishAt > now ? input.publishAt : now;
    const expiresAt = input.expiresAt !== undefined ? input.expiresAt : post.expiresAt;
    if (expiresAt && expiresAt <= publishAt) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'Données invalides',
        errors: [
          {
            field: 'expiresAt',
            message: 'La date de fin doit être postérieure à la date de publication',
          },
        ],
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // Garde d'état : deux éditeurs qui valident en même temps ne publient (et ne numérotent) qu'une fois.
      const claimed = await tx.newsPost.updateMany({
        where: { id, status: 'submitted' },
        data: {
          status: 'published',
          reviewedById: actor.id,
          publishAt,
          expiresAt,
          rejectionReason: null,
          notifiedAt: null,
          pinned: input.pinned ?? false,
        },
      });
      if (claimed.count === 0) throw new ConflictException(CONFLICT.publish);

      if (category.numbered && post.number === null) {
        const year = publishAt.getUTCFullYear();
        const rows = await tx.$queryRaw<{ last: number }[]>`
          INSERT INTO news_counters (year, last) VALUES (${year}, 1)
          ON CONFLICT (year) DO UPDATE SET last = news_counters.last + 1 RETURNING last`;
        await tx.newsPost.update({
          where: { id },
          data: { number: rows[0]!.last, numberYear: year },
        });
      }
      // Une seule annonce « à la une » à la fois (EF-10).
      if (input.pinned)
        await tx.newsPost.updateMany({
          where: { pinned: true, id: { not: id } },
          data: { pinned: false },
        });
      // La nouvelle version d'une note remplace l'ancienne, qui reste consultable (EF-24).
      if (post.supersedesId)
        await tx.newsPost.update({
          where: { id: post.supersedesId },
          data: { status: 'archived', pinned: false, supersededById: id },
        });
      return tx.newsPost.findUniqueOrThrow({ where: { id } });
    });

    await this.record('published', actor, meta, id, {
      scheduled: publishAt > now,
      reference: reference(updated),
      pinned: updated.pinned,
    });
    await this.jobs.enqueueUnique(RELEASE_JOB); // la notification part au prochain relevé de la file
    return this.detail(updated, actor);
  }

  async reject(id: string, reason: string, actor: Actor, meta: Meta) {
    const { post, ctx } = await this.load(id, actor);
    this.enforce('reject', ctx);
    const claimed = await this.prisma.newsPost.updateMany({
      where: { id, status: 'submitted' },
      data: { status: 'rejected', reviewedById: actor.id, rejectionReason: reason },
    });
    if (claimed.count === 0) throw new ConflictException(CONFLICT.reject);
    await this.record('rejected', actor, meta, id, { reason });
    await this.notifications.notifyUsers('news.rejected', [post.authorId], {
      content: `Votre publication « ${post.title} » a été refusée : ${reason}`,
      link: `/actualites/${id}`,
    });
    return this.detail(await this.prisma.newsPost.findUniqueOrThrow({ where: { id } }), actor);
  }

  async archive(id: string, actor: Actor, meta: Meta) {
    const { ctx } = await this.load(id, actor);
    this.enforce('archive', ctx);
    const updated = await this.prisma.newsPost.update({
      where: { id },
      data: { status: 'archived', pinned: false },
    });
    await this.record('archived', actor, meta, id, { reason: 'manual' });
    return this.detail(updated, actor);
  }

  async restore(id: string, input: { expiresAt?: Date | null }, actor: Actor, meta: Meta) {
    const { post, ctx } = await this.load(id, actor);
    this.enforce('restore', ctx);
    const expiresAt = input.expiresAt !== undefined ? input.expiresAt : post.expiresAt;
    if (expiresAt && expiresAt <= new Date()) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'Données invalides',
        errors: [
          {
            field: 'expiresAt',
            message: 'La date de fin est dépassée : indiquez une nouvelle date de fin',
          },
        ],
      });
    }
    const updated = await this.prisma.newsPost.update({
      where: { id },
      data: { status: 'published', expiresAt },
    });
    await this.record('restored', actor, meta, id);
    return this.detail(updated, actor);
  }

  async pin(id: string, pinned: boolean, actor: Actor, meta: Meta) {
    const { ctx } = await this.load(id, actor);
    this.enforce('pin', ctx);
    const updated = await this.prisma.$transaction(async (tx) => {
      if (pinned)
        await tx.newsPost.updateMany({
          where: { pinned: true, id: { not: id } },
          data: { pinned: false },
        });
      return tx.newsPost.update({ where: { id }, data: { pinned } });
    });
    await this.record(pinned ? 'pinned' : 'unpinned', actor, meta, id);
    return this.detail(updated, actor);
  }

  /** Crée une nouvelle version (brouillon) d'une publication publiée ; un autre éditeur devra la publier (EF-24). */
  async correct(id: string, actor: Actor, meta: Meta) {
    const { post, ctx } = await this.load(id, actor);
    this.enforce('correct', ctx);
    const pending = await this.prisma.newsPost.count({
      where: { supersedesId: id, status: { in: ['draft', 'submitted', 'rejected'] } },
    });
    if (pending)
      throw new ConflictException('Une correction de cette publication est déjà en cours.');
    const created = await this.prisma.newsPost.create({
      data: {
        title: post.title,
        body: post.body,
        bodyText: post.bodyText,
        categoryId: post.categoryId,
        authorId: actor.id,
        expiresAt: post.expiresAt,
        number: post.number,
        numberYear: post.numberYear,
        version: post.version + 1,
        supersedesId: post.id,
      },
    });
    await this.record('corrected', actor, meta, created.id, {
      from: post.id,
      version: created.version,
    });
    return this.detail(created, actor);
  }

  async remove(id: string, actor: Actor, meta: Meta) {
    const { ctx } = await this.load(id, actor);
    this.enforce('delete', ctx);
    await this.attachments.removeAllOf(id);
    await this.prisma.newsPost.delete({ where: { id } });
    await this.record('deleted', actor, meta, id);
  }

  // ------------------------------------------------------------------ image et pièces jointes

  /** Dépose l'image ou une pièce jointe : même droit que la modification du texte (EF-21, EF-22). */
  async addAttachment(id: string, role: AttachmentRole, req: Request, actor: Actor, meta: Meta) {
    const { ctx } = await this.load(id, actor);
    this.enforce('edit', ctx);
    const added = await this.attachments.add(id, role, req, actor.id);
    await this.record('attachment_added', actor, meta, id, { name: added.name, role });
    return added;
  }

  async removeAttachment(id: string, attachmentId: string, actor: Actor, meta: Meta) {
    const { ctx } = await this.load(id, actor);
    this.enforce('edit', ctx);
    const removed = await this.attachments.remove(id, attachmentId);
    await this.record('attachment_removed', actor, meta, id, { name: removed.name });
  }

  /** Téléchargement : visible = publication lisible par l'appelant (404 sinon) et fichier analysé sain. */
  async downloadAttachment(
    id: string,
    attachmentId: string,
    res: Response,
    actor: Actor,
    meta: Meta,
  ) {
    await this.get(id, actor);
    const sent = await this.attachments.send(id, attachmentId, res);
    // Lecture libre (AD-11) : seul un agent connecté laisse une trace nominative.
    if (sent.role === 'attachment' && actor.id) {
      await this.record('attachment_downloaded', actor, meta, id, { name: sent.name });
    }
  }

  // ------------------------------------------------------------------ tâches de fond

  /** Diffuse la notification « nouvelle annonce » dès qu'une publication devient visible (y compris différée). */
  async releaseDue(): Promise<number> {
    const now = new Date();
    const due = await this.prisma.newsPost.findMany({
      where: { status: 'published', notifiedAt: null, publishAt: { lte: now } },
      take: 100,
    });
    let sent = 0;
    for (const post of due) {
      // Garde : une seule notification par publication, même si deux exécuteurs passent en même temps.
      const claimed = await this.prisma.newsPost.updateMany({
        where: { id: post.id, notifiedAt: null },
        data: { notifiedAt: now },
      });
      if (claimed.count === 0 || (post.expiresAt && post.expiresAt <= now)) continue;
      const ref = reference(post);
      const content =
        post.version > 1
          ? `Note de service ${ref} mise à jour : « ${post.title} »`
          : ref
            ? `Nouvelle note de service ${ref} : « ${post.title} »`
            : `Nouvelle annonce : « ${post.title} »`;
      await this.notifications.broadcast(
        'news.published',
        { kind: 'all' },
        { content, link: `/actualites/${post.id}`, exceptUserId: post.reviewedById ?? undefined },
      );
      sent++;
    }
    return sent;
  }

  /** Archive les annonces dont la date de fin est dépassée (EF-25). */
  async archiveExpired(): Promise<number> {
    const expired = await this.prisma.newsPost.findMany({
      where: { status: 'published', expiresAt: { lte: new Date() } },
      select: { id: true },
    });
    for (const { id } of expired) {
      const claimed = await this.prisma.newsPost.updateMany({
        where: { id, status: 'published', expiresAt: { lte: new Date() } },
        data: { status: 'archived', pinned: false },
      });
      if (claimed.count)
        await this.audit.record({
          action: 'news.archived',
          objectType: 'news',
          objectId: id,
          details: { reason: 'expired' },
        });
    }
    return expired.length;
  }
}
