import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { toCsv } from '../../core/admin/csv.js';
import { AuditService } from '../../core/audit/audit.service.js';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { HomeBlockRegistry } from '../../core/home/home-block.registry.js';
import { JobQueue } from '../../core/jobs/job-queue.service.js';
import { JobRunner } from '../../core/jobs/job-runner.service.js';
import { NotificationService } from '../../core/notifications/notification.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { matchIds } from '../../core/search/text-match.js';
import type { TrainingCourse, TrainingSession } from '../../generated/prisma/client.js';
import { PAGE_SIZE } from './schemas.js';

export const MANAGE = 'training.manage';
const REMINDER_JOB = 'training.reminders';
const HOUR = 3_600_000;
/** Places occupées : un inscrit, ou quelqu'un qui l'était et dont la présence est saisie. */
const SEATS = ['enrolled', 'present', 'absent'];

export interface Actor {
  id: string;
  name: string;
  permissions: string[];
}
export interface Meta {
  ip?: string;
}
const isManager = (a: Actor) => a.permissions.includes(MANAGE);

type Tx = Prisma.TransactionClient;
type SessionState = 'open' | 'full' | 'closed' | 'finished' | 'cancelled';

const fmt = (d: Date) =>
  `${d.toISOString().slice(8, 10)}/${d.toISOString().slice(5, 7)}/${d.toISOString().slice(0, 4)}`;
const hm = (d: Date) => d.toISOString().slice(11, 16);
const when = (s: Pick<TrainingSession, 'startsAt' | 'endsAt'>) =>
  `le ${fmt(s.startsAt)} de ${hm(s.startsAt)} à ${hm(s.endsAt)}`;

/**
 * Formations (FOR-01 à FOR-05, FOR-08). Les places sont comptées sous verrou de la ligne de session (`FOR UPDATE`) :
 * deux inscriptions simultanées ne dépassent jamais la capacité, et la promotion depuis la liste d'attente est
 * atomique avec la libération de la place.
 */
@Injectable()
export class TrainingService implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(HomeBlockRegistry) private readonly home: HomeBlockRegistry,
    @Inject(JobQueue) private readonly jobs: JobQueue,
    @Inject(JobRunner) private readonly runner: JobRunner,
  ) {}

  onModuleInit() {
    this.jobs.register(REMINDER_JOB, () => this.sendReminders());
    this.runner.every(REMINDER_JOB, HOUR);
    this.home.register('training', 'upcoming', (ctx) => this.upcoming(ctx.userId));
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
      action: `training.${action}`,
      userId: actor.id,
      ipAddress: meta.ip,
      objectType: 'training',
      objectId: id,
      details,
    });
  }

  private lock(tx: Tx, sessionId: string) {
    return tx.$queryRaw`SELECT id FROM training_sessions WHERE id = ${sessionId}::uuid FOR UPDATE`;
  }

  private stateOf(s: TrainingSession, taken: number, now = new Date()): SessionState {
    if (s.cancelled) return 'cancelled';
    if (s.endsAt < now) return 'finished';
    if (now > s.deadline || now >= s.startsAt) return 'closed';
    return taken >= s.capacity ? 'full' : 'open';
  }

  private courseView(c: TrainingCourse) {
    return {
      id: c.id,
      title: c.title,
      description: c.description,
      audience: c.audience,
      duration: c.duration,
      mode: c.mode as 'onsite' | 'remote',
      location: c.location,
      instructor: c.instructor,
      theme: c.theme,
      active: c.active,
    };
  }

  private async load(id: string, actor: Actor) {
    const course = await this.prisma.trainingCourse.findUnique({ where: { id } });
    if (!course || (!course.active && !isManager(actor))) {
      throw new NotFoundException('Formation introuvable.');
    }
    return course;
  }

  private async loadSession(id: string) {
    const s = await this.prisma.trainingSession.findUnique({
      where: { id },
      include: { course: true },
    });
    if (!s) throw new NotFoundException('Session introuvable.');
    return s;
  }

  private async notify(type: string, userIds: string[], content: string, link: string) {
    if (userIds.length) await this.notifications.notifyUsers(type, userIds, { content, link });
  }

  // ------------------------------------------------------------------ catalogue (FOR-01)

  async list(actor: Actor, q: { q?: string; theme?: string; page: number }) {
    // Texte : sans accents ni casse, jokers neutralisés (même moteur que la recherche globale).
    const ids = (q.q ?? '').trim()
      ? await matchIds(
          this.prisma,
          {
            table: 'training_courses',
            columns: ['title', 'description', 'instructor', 'theme'],
            where: isManager(actor) ? undefined : Prisma.sql`active = true`,
          },
          q.q!,
        )
      : null;
    const where: Prisma.TrainingCourseWhereInput = {
      ...(isManager(actor) ? {} : { active: true }),
      ...(q.theme ? { theme: q.theme } : {}),
      ...(ids ? { id: { in: ids } } : {}),
    };
    const [total, rows, themes] = await Promise.all([
      this.prisma.trainingCourse.count({ where }),
      this.prisma.trainingCourse.findMany({
        where,
        orderBy: [{ title: 'asc' }, { id: 'asc' }],
        skip: (q.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.trainingCourse.findMany({
        where: { theme: { not: '' }, ...(isManager(actor) ? {} : { active: true }) },
        distinct: ['theme'],
        select: { theme: true },
        orderBy: { theme: 'asc' },
      }),
    ]);
    const now = new Date();
    const next = await this.prisma.trainingSession.findMany({
      where: { courseId: { in: rows.map((r) => r.id) }, cancelled: false, startsAt: { gt: now } },
      orderBy: { startsAt: 'asc' },
    });
    return {
      total,
      page: q.page,
      pageSize: PAGE_SIZE,
      themes: themes.map((t) => t.theme),
      items: rows.map((c) => ({
        ...this.courseView(c),
        nextSession: next.find((s) => s.courseId === c.id)?.startsAt.toISOString() ?? null,
      })),
    };
  }

  async createCourse(
    actor: Actor,
    input: Omit<ReturnType<typeof this.courseView>, 'id' | 'active'> & { active?: boolean },
    meta: Meta,
  ) {
    const course = await this.prisma.trainingCourse.create({ data: input });
    await this.record('course_created', actor, meta, course.id, { title: course.title });
    return this.courseView(course);
  }

  async updateCourse(id: string, actor: Actor, input: Record<string, unknown>, meta: Meta) {
    await this.load(id, actor);
    const course = await this.prisma.trainingCourse.update({ where: { id }, data: input });
    await this.record('course_updated', actor, meta, id, { fields: Object.keys(input) });
    return this.courseView(course);
  }

  // ------------------------------------------------------------------ détail et sessions (FOR-02)

  async detail(id: string, actor: Actor) {
    const course = await this.load(id, actor);
    const sessions = await this.prisma.trainingSession.findMany({
      where: { courseId: id },
      orderBy: { startsAt: 'asc' },
      include: { enrollments: { select: { userId: true, status: true, queuedAt: true } } },
    });
    const now = new Date();
    return {
      ...this.courseView(course),
      sessions: sessions.map((s) => {
        const taken = s.enrollments.filter((e) => SEATS.includes(e.status)).length;
        const waiting = s.enrollments
          .filter((e) => e.status === 'waitlist')
          .sort((a, b) => a.queuedAt.getTime() - b.queuedAt.getTime());
        const mine = s.enrollments.find((e) => e.userId === actor.id);
        return {
          id: s.id,
          startsAt: s.startsAt.toISOString(),
          endsAt: s.endsAt.toISOString(),
          deadline: s.deadline.toISOString(),
          capacity: s.capacity,
          taken,
          waiting: waiting.length,
          state: this.stateOf(s, taken, now),
          mine:
            mine && mine.status !== 'cancelled'
              ? {
                  status: mine.status,
                  position:
                    mine.status === 'waitlist'
                      ? waiting.findIndex((w) => w.userId === actor.id) + 1
                      : null,
                }
              : null,
        };
      }),
    };
  }

  private checkSession(input: { startsAt: Date; endsAt: Date; deadline: Date }) {
    if (input.endsAt <= input.startsAt)
      throw new BadRequestException('La fin doit suivre le début.');
    if (input.deadline > input.startsAt) {
      throw new BadRequestException('La date limite d’inscription doit précéder le début.');
    }
  }

  async createSession(
    courseId: string,
    actor: Actor,
    input: { startsAt: string; endsAt: string; capacity: number; deadline: string },
    meta: Meta,
  ) {
    const course = await this.load(courseId, actor);
    const data = {
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      deadline: new Date(input.deadline),
      capacity: input.capacity,
    };
    this.checkSession(data);
    if (data.startsAt.getTime() < Date.now())
      throw new BadRequestException('Cette session commence dans le passé.');
    const session = await this.prisma.trainingSession.create({ data: { ...data, courseId } });
    await this.record('session_created', actor, meta, session.id, {
      course: course.title,
      startsAt: session.startsAt,
      capacity: session.capacity,
    });
    return { id: session.id };
  }

  async updateSession(
    id: string,
    actor: Actor,
    input: { startsAt?: string; endsAt?: string; capacity?: number; deadline?: string },
    meta: Meta,
  ) {
    const promoted: { userId: string; link: string; content: string }[] = [];
    let changedTimes = false;
    let session!: Awaited<ReturnType<TrainingService['loadSession']>>;
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const current = await tx.trainingSession.findUnique({
        where: { id },
        include: { course: true },
      });
      if (!current) throw new NotFoundException('Session introuvable.');
      if (current.cancelled) throw new ConflictException('Cette session est annulée.');
      const data = {
        startsAt: input.startsAt ? new Date(input.startsAt) : current.startsAt,
        endsAt: input.endsAt ? new Date(input.endsAt) : current.endsAt,
        deadline: input.deadline ? new Date(input.deadline) : current.deadline,
        capacity: input.capacity ?? current.capacity,
      };
      this.checkSession(data);
      const taken = await tx.trainingEnrollment.count({
        where: { sessionId: id, status: { in: SEATS } },
      });
      if (data.capacity < taken) {
        throw new ConflictException(
          `Il y a déjà ${taken} inscrits : la capacité ne peut pas descendre en dessous.`,
        );
      }
      changedTimes =
        data.startsAt.getTime() !== current.startsAt.getTime() ||
        data.endsAt.getTime() !== current.endsAt.getTime();
      session = {
        ...(await tx.trainingSession.update({
          where: { id },
          data: { ...data, ...(changedTimes ? { reminderSentAt: null } : {}) },
        })),
        course: current.course,
      };
      // Des places se libèrent : la liste d'attente avance.
      let free = data.capacity - taken;
      while (free > 0) {
        const next = await tx.trainingEnrollment.findFirst({
          where: { sessionId: id, status: 'waitlist' },
          orderBy: { queuedAt: 'asc' },
        });
        if (!next) break;
        await tx.trainingEnrollment.update({
          where: { id: next.id },
          data: { status: 'enrolled' },
        });
        promoted.push({
          userId: next.userId,
          link: `/formations/${current.courseId}`,
          content: `Une place s’est libérée : vous êtes inscrit à « ${current.course.title} » ${when(data)}.`,
        });
        free -= 1;
      }
    });
    await this.record('session_updated', actor, meta, id, {
      course: session.course.title,
      fields: Object.keys(input),
    });
    for (const p of promoted) {
      await this.record('promoted', actor, meta, id, { userId: p.userId });
      await this.notify('training.promoted', [p.userId], p.content, p.link);
    }
    if (changedTimes) {
      const enrolled = await this.prisma.trainingEnrollment.findMany({
        where: { sessionId: id, status: { in: ['enrolled', 'waitlist'] } },
        select: { userId: true },
      });
      await this.notify(
        'training.session-changed',
        enrolled.map((e) => e.userId),
        `La session « ${session.course.title} » a changé : elle a maintenant lieu ${when(session)}.`,
        `/formations/${session.courseId}`,
      );
    }
    return { id };
  }

  async cancelSession(id: string, actor: Actor, meta: Meta) {
    const session = await this.loadSession(id);
    if (session.cancelled) throw new ConflictException('Cette session est déjà annulée.');
    const affected = await this.prisma.trainingEnrollment.findMany({
      where: { sessionId: id, status: { in: ['enrolled', 'waitlist'] } },
      select: { userId: true },
    });
    await this.prisma.$transaction([
      this.prisma.trainingSession.update({ where: { id }, data: { cancelled: true } }),
      this.prisma.trainingEnrollment.updateMany({
        where: { sessionId: id, status: { in: ['enrolled', 'waitlist'] } },
        data: { status: 'cancelled' },
      }),
    ]);
    await this.record('session_cancelled', actor, meta, id, {
      course: session.course.title,
      startsAt: session.startsAt,
      notified: affected.length,
    });
    await this.notify(
      'training.session-cancelled',
      affected.map((a) => a.userId),
      `La session « ${session.course.title} » ${when(session)} est annulée.`,
      `/formations/${session.courseId}`,
    );
    return { id };
  }

  // ------------------------------------------------------------------ inscription (FOR-03)

  async enroll(sessionId: string, actor: Actor, meta: Meta) {
    let status: 'enrolled' | 'waitlist' = 'enrolled';
    let title = '';
    let courseId = '';
    let timing = { startsAt: new Date(), endsAt: new Date() };
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, sessionId);
      const s = await tx.trainingSession.findUnique({
        where: { id: sessionId },
        include: { course: true },
      });
      if (!s || (!s.course.active && !isManager(actor)))
        throw new NotFoundException('Session introuvable.');
      const now = new Date();
      if (s.cancelled) throw new ConflictException('Cette session est annulée.');
      if (s.endsAt < now) throw new ConflictException('Cette session est terminée.');
      if (now > s.deadline || now >= s.startsAt) {
        throw new ConflictException('Les inscriptions à cette session sont closes.');
      }
      const mine = await tx.trainingEnrollment.findUnique({
        where: { sessionId_userId: { sessionId, userId: actor.id } },
      });
      if (mine && ['enrolled', 'waitlist'].includes(mine.status)) {
        throw new ConflictException('Vous êtes déjà inscrit à cette session.');
      }
      const taken = await tx.trainingEnrollment.count({
        where: { sessionId, status: { in: SEATS } },
      });
      status = taken < s.capacity ? 'enrolled' : 'waitlist';
      const data = { status, queuedAt: now };
      if (mine) await tx.trainingEnrollment.update({ where: { id: mine.id }, data });
      else await tx.trainingEnrollment.create({ data: { sessionId, userId: actor.id, ...data } });
      title = s.course.title;
      courseId = s.courseId;
      timing = s;
    });
    await this.record(status === 'enrolled' ? 'enrolled' : 'waitlisted', actor, meta, sessionId, {
      course: title,
    });
    await this.notify(
      'training.enrolled',
      [actor.id],
      status === 'enrolled'
        ? `Votre inscription à « ${title} » ${when(timing)} est confirmée.`
        : `La session « ${title} » ${when(timing)} est complète : vous êtes sur liste d’attente.`,
      `/formations/${courseId}`,
    );
    return { status };
  }

  async unenroll(sessionId: string, actor: Actor, meta: Meta) {
    let promotedUser: string | null = null;
    let title = '';
    let courseId = '';
    let timing = { startsAt: new Date(), endsAt: new Date() };
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, sessionId);
      const s = await tx.trainingSession.findUnique({
        where: { id: sessionId },
        include: { course: true },
      });
      if (!s) throw new NotFoundException('Session introuvable.');
      const mine = await tx.trainingEnrollment.findUnique({
        where: { sessionId_userId: { sessionId, userId: actor.id } },
      });
      if (!mine || !['enrolled', 'waitlist'].includes(mine.status)) {
        throw new NotFoundException('Vous n’êtes pas inscrit à cette session.');
      }
      if (new Date() > s.deadline) {
        throw new ConflictException('La date limite de désinscription est dépassée.');
      }
      await tx.trainingEnrollment.update({ where: { id: mine.id }, data: { status: 'cancelled' } });
      title = s.course.title;
      courseId = s.courseId;
      timing = s;
      if (mine.status === 'enrolled') {
        const next = await tx.trainingEnrollment.findFirst({
          where: { sessionId, status: 'waitlist' },
          orderBy: { queuedAt: 'asc' },
        });
        if (next) {
          await tx.trainingEnrollment.update({
            where: { id: next.id },
            data: { status: 'enrolled' },
          });
          promotedUser = next.userId;
        }
      }
    });
    await this.record('unenrolled', actor, meta, sessionId, { course: title });
    if (promotedUser) {
      await this.record('promoted', actor, meta, sessionId, { userId: promotedUser });
      await this.notify(
        'training.promoted',
        [promotedUser],
        `Une place s’est libérée : vous êtes inscrit à « ${title} » ${when(timing)}.`,
        `/formations/${courseId}`,
      );
    }
    return { status: 'cancelled' as const };
  }

  // ------------------------------------------------------------------ inscrits, présence, export (FOR-04)

  async enrollments(sessionId: string) {
    const s = await this.loadSession(sessionId);
    const rows = await this.prisma.trainingEnrollment.findMany({
      where: { sessionId, status: { not: 'cancelled' } },
      orderBy: { queuedAt: 'asc' },
    });
    const users = await this.prisma.user.findMany({
      where: { id: { in: rows.map((r) => r.userId) } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        department: { select: { name: true } },
      },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    return {
      session: {
        id: s.id,
        course: s.course.title,
        startsAt: s.startsAt.toISOString(),
        endsAt: s.endsAt.toISOString(),
        capacity: s.capacity,
        started: s.startsAt <= new Date(),
      },
      items: rows.map((r) => {
        const u = byId.get(r.userId);
        return {
          userId: r.userId,
          firstName: u?.firstName ?? '',
          lastName: u?.lastName ?? '',
          email: u?.email ?? '',
          department: u?.department?.name ?? null,
          status: r.status as 'enrolled' | 'waitlist' | 'present' | 'absent',
        };
      }),
    };
  }

  async recordAttendance(
    sessionId: string,
    actor: Actor,
    entries: { userId: string; status: 'present' | 'absent' }[],
    meta: Meta,
  ) {
    const s = await this.loadSession(sessionId);
    if (s.cancelled) throw new ConflictException('Cette session est annulée.');
    if (s.startsAt > new Date()) {
      throw new ConflictException('La présence se saisit à partir du début de la session.');
    }
    const rows = await this.prisma.trainingEnrollment.findMany({
      where: { sessionId, userId: { in: entries.map((e) => e.userId) }, status: { in: SEATS } },
    });
    if (rows.length !== new Set(entries.map((e) => e.userId)).size) {
      throw new BadRequestException('Seuls les inscrits (hors liste d’attente) ont une présence.');
    }
    await this.prisma.$transaction(
      entries.map((e) =>
        this.prisma.trainingEnrollment.update({
          where: { sessionId_userId: { sessionId, userId: e.userId } },
          data: { status: e.status },
        }),
      ),
    );
    await this.record('attendance_recorded', actor, meta, sessionId, {
      course: s.course.title,
      count: entries.length,
    });
    return { updated: entries.length };
  }

  async exportCsv(sessionId: string, actor: Actor, meta: Meta) {
    const data = await this.enrollments(sessionId);
    const label = {
      enrolled: 'Inscrit',
      waitlist: 'Liste d’attente',
      present: 'Présent',
      absent: 'Absent',
    };
    const csv = toCsv([
      ['Nom', 'Prénom', 'Courriel', 'Direction', 'Statut'],
      ...data.items.map((i) => [
        i.lastName,
        i.firstName,
        i.email,
        i.department ?? '',
        label[i.status],
      ]),
    ]);
    await this.record('exported', actor, meta, sessionId, {
      course: data.session.course,
      rows: data.items.length,
    });
    return { csv, filename: `inscrits-${data.session.startsAt.slice(0, 10)}.csv` };
  }

  // ------------------------------------------------------------------ rappel et accueil (FOR-05, FOR-08)

  /** Tâche récurrente : prévient les inscrits des sessions qui commencent dans les 24 prochaines heures. */
  async sendReminders() {
    const now = new Date();
    const sessions = await this.prisma.trainingSession.findMany({
      where: {
        cancelled: false,
        reminderSentAt: null,
        startsAt: { gt: now, lte: new Date(now.getTime() + 24 * HOUR) },
      },
      include: {
        course: true,
        enrollments: { where: { status: 'enrolled' }, select: { userId: true } },
      },
    });
    for (const s of sessions) {
      // Marqué d'abord : une panne au milieu ne provoque jamais un second rappel.
      const claimed = await this.prisma.trainingSession.updateMany({
        where: { id: s.id, reminderSentAt: null },
        data: { reminderSentAt: now },
      });
      if (claimed.count === 0) continue;
      await this.notify(
        'training.reminder',
        s.enrollments.map((e) => e.userId),
        `Rappel : « ${s.course.title} » a lieu ${when(s)}${s.course.location ? `, ${s.course.location}` : ''}.`,
        `/formations/${s.courseId}`,
      );
    }
  }

  /** « Prochaines formations » : les trois prochaines sessions ouvertes, avec l'état de l'inscription de l'agent. */
  async upcoming(userId: string | null) {
    if (!userId) return null;
    const now = new Date();
    const rows = await this.prisma.trainingSession.findMany({
      where: { cancelled: false, startsAt: { gt: now }, course: { active: true } },
      orderBy: { startsAt: 'asc' },
      take: 3,
      include: {
        course: { select: { title: true } },
        enrollments: { where: { userId }, select: { status: true } },
      },
    });
    return {
      items: rows.map((s) => ({
        sessionId: s.id,
        courseId: s.courseId,
        title: s.course.title,
        startsAt: s.startsAt.toISOString(),
        mine:
          s.enrollments[0] && s.enrollments[0].status !== 'cancelled'
            ? s.enrollments[0].status
            : null,
      })),
    };
  }
}
