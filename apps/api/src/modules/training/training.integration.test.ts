import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../core/database/prisma-client.js';
import { seedCore } from '../../core/database/seed-core.js';
import { discoverModules } from '../../core/modules/discovery.js';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';
import { TrainingService } from './training.service.js';

type Session = Awaited<ReturnType<typeof loginAs>> & { id: string };

const DAY = 86_400_000;
const inDays = (n: number, hours = 9) => {
  const d = new Date(Date.now() + n * DAY);
  d.setUTCHours(hours, 0, 0, 0);
  return d;
};

describe.skipIf(!TEST_DATABASE_URL)('Formations (FOR-01 à FOR-05, FOR-08)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let a: Session, b: Session, c: Session, manager: Session;
  let courseId: string;
  const tag = Math.random().toString(36).slice(2, 8);

  const session = async (roles: string[], names?: [string, string]): Promise<Session> => {
    const user = await createUser(prisma, roles);
    if (names) {
      await prisma.user.update({
        where: { id: user.id },
        data: { firstName: names[0], lastName: names[1] },
      });
    }
    return { ...(await loginAs(app, user)), id: user.id };
  };
  const send = (s: Session, method: 'post' | 'patch' | 'put', path: string, body?: object) => {
    const r = s.agent[method]('/api' + path).set('X-CSRF-Token', s.csrf);
    return body === undefined ? r : r.send(body);
  };
  const newCourse = async (title: string, extra: Record<string, unknown> = {}) =>
    (
      await send(manager, 'post', '/training/courses', {
        title,
        description: 'Une formation de test sur les outils de bureautique.',
        theme: 'Bureautique',
        mode: 'onsite',
        ...extra,
      }).expect(201)
    ).body as { id: string };
  const newSession = async (course: string, extra: Record<string, unknown> = {}) =>
    (
      await send(manager, 'post', '/training/courses/' + course + '/sessions', {
        startsAt: inDays(10).toISOString(),
        endsAt: inDays(10, 17).toISOString(),
        deadline: inDays(8).toISOString(),
        capacity: 2,
        ...extra,
      }).expect(201)
    ).body as { id: string };
  const enroll = (s: Session, sessionId: string) =>
    send(s, 'post', '/training/sessions/' + sessionId + '/enroll');
  const notificationsOf = (userId: string, type: string) =>
    prisma.notification.findMany({ where: { userId, type } });

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules());
    [a, b, c, manager] = await Promise.all([
      session(['agent'], ['Awa', 'DIOP']),
      session(['agent']),
      session(['agent']),
      session(['editor']),
    ]);
    courseId = (await newCourse('Excel avancé ' + tag)).id;
  });
  afterAll(async () => {
    await prisma?.trainingEnrollment.deleteMany({});
    await prisma?.trainingSession.deleteMany({});
    await prisma?.trainingCourse.deleteMany({});
    await app?.close();
    await prisma?.$disconnect();
  });

  describe('accès et catalogue (FOR-01)', () => {
    it('un visiteur n’a aucun accès ; un agent ne peut ni créer ni modifier', async () => {
      await request(app.getHttpServer()).get('/api/training/courses').expect(401);
      await send(a, 'post', '/training/courses', {
        title: 'Pirate',
        description: 'Pas de droit.',
      }).expect(403);
      await send(a, 'patch', '/training/courses/' + courseId, { theme: 'X' }).expect(403);
      await send(a, 'post', '/training/courses/' + courseId + '/sessions', {}).expect(403);
      await a.agent
        .get('/api/training/sessions/00000000-0000-4000-8000-000000000000/enrollments')
        .expect(403);
    });

    it('recherche (sans accents ni casse) et filtre par thème', async () => {
      const other = await newCourse('Sécurité informatique ' + tag, { theme: 'Sécurité' });
      const byText = await a.agent.get('/api/training/courses?q=SECURITE ' + tag).expect(200);
      const ids = byText.body.items.map((i: { id: string }) => i.id);
      expect(ids).toContain(other.id);
      expect(ids).not.toContain(courseId);
      const byTheme = await a.agent.get('/api/training/courses?theme=Bureautique').expect(200);
      expect(byTheme.body.items.map((i: { id: string }) => i.id)).toContain(courseId);
      expect(byTheme.body.themes).toEqual(expect.arrayContaining(['Bureautique', 'Sécurité']));
      await a.agent.get('/api/training/courses?page=0').expect(400);
    });

    it('une formation retirée disparaît pour l’agent (404) mais pas pour le responsable', async () => {
      const gone = await newCourse('Retirée ' + tag);
      await send(manager, 'patch', '/training/courses/' + gone.id, { active: false }).expect(200);
      await a.agent.get('/api/training/courses/' + gone.id).expect(404);
      await manager.agent.get('/api/training/courses/' + gone.id).expect(200);
      const list = await a.agent.get('/api/training/courses?q=Retirée ' + tag).expect(200);
      expect(list.body.total).toBe(0);
    });

    it('la recherche globale renvoie les formations aux agents, jamais aux visiteurs', async () => {
      const q = encodeURIComponent('Excel avancé ' + tag);
      const res = await a.agent.get('/api/search?q=' + q).expect(200);
      const group = res.body.groups.find((g: { type: string }) => g.type === 'training');
      expect(group?.total).toBe(1);
      const visitor = await request(app.getHttpServer())
        .get('/api/search?q=' + q)
        .expect(200);
      expect(
        visitor.body.groups.find((g: { type: string }) => g.type === 'training'),
      ).toBeUndefined();
      expect(JSON.stringify(visitor.body.groups)).not.toContain('Excel avancé');
    });
  });

  describe('sessions (FOR-02) et inscriptions (FOR-03)', () => {
    it('refuse une session incohérente : fin avant début, date limite après le début, passé', async () => {
      const base = {
        startsAt: inDays(10).toISOString(),
        endsAt: inDays(10, 17).toISOString(),
        deadline: inDays(8).toISOString(),
        capacity: 2,
      };
      const post = (over: object) =>
        send(manager, 'post', '/training/courses/' + courseId + '/sessions', { ...base, ...over });
      await post({ endsAt: inDays(10, 8).toISOString() }).expect(400);
      await post({ deadline: inDays(11).toISOString() }).expect(400);
      await post({
        startsAt: inDays(-3).toISOString(),
        endsAt: inDays(-3, 17).toISOString(),
        deadline: inDays(-4).toISOString(),
      }).expect(400);
      await post({ capacity: 0 }).expect(400);
    });

    it('inscrit jusqu’à la capacité, puis met en liste d’attente ; double inscription refusée', async () => {
      const s = await newSession(courseId, { capacity: 2 });
      expect((await enroll(a, s.id).expect(200)).body.status).toBe('enrolled');
      await enroll(a, s.id).expect(409);
      expect((await enroll(b, s.id).expect(200)).body.status).toBe('enrolled');
      expect((await enroll(c, s.id).expect(200)).body.status).toBe('waitlist');
      const detail = await c.agent.get('/api/training/courses/' + courseId).expect(200);
      const view = detail.body.sessions.find((x: { id: string }) => x.id === s.id);
      expect(view).toMatchObject({ capacity: 2, taken: 2, waiting: 1, state: 'full' });
      expect(view.mine).toEqual({ status: 'waitlist', position: 1 });
      expect((await notificationsOf(c.id, 'training.enrolled')).length).toBeGreaterThan(0);
    });

    it('une désinscription promeut le premier de la liste d’attente, notifié', async () => {
      const s = await newSession(courseId, { capacity: 1 });
      await enroll(a, s.id).expect(200);
      await enroll(b, s.id).expect(200); // attente
      await enroll(c, s.id).expect(200); // attente, après b
      await send(a, 'post', '/training/sessions/' + s.id + '/unenroll').expect(200);
      const rows = await prisma.trainingEnrollment.findMany({ where: { sessionId: s.id } });
      const status = (u: Session) => rows.find((r) => r.userId === u.id)?.status;
      expect([status(a), status(b), status(c)]).toEqual(['cancelled', 'enrolled', 'waitlist']);
      expect((await notificationsOf(b.id, 'training.promoted')).length).toBeGreaterThan(0);
      await send(a, 'post', '/training/sessions/' + s.id + '/unenroll').expect(404);
      // Se réinscrire après annulation passe en fin de file.
      expect((await enroll(a, s.id).expect(200)).body.status).toBe('waitlist');
    });

    it('sous requêtes simultanées, la capacité n’est jamais dépassée', async () => {
      const users = await Promise.all(Array.from({ length: 8 }, () => session(['agent'])));
      const s = await newSession(courseId, { capacity: 3 });
      const results = await Promise.all(users.map((u) => enroll(u, s.id)));
      expect(results.every((r) => r.status === 200)).toBe(true);
      const statuses = results.map((r) => r.body.status as string);
      expect(statuses.filter((x) => x === 'enrolled')).toHaveLength(3);
      expect(statuses.filter((x) => x === 'waitlist')).toHaveLength(5);
      const seated = await prisma.trainingEnrollment.count({
        where: { sessionId: s.id, status: 'enrolled' },
      });
      expect(seated).toBe(3);
    });

    it('refuse après la date limite, pour une session terminée ; désinscription après la limite refusée', async () => {
      const closed = await newSession(courseId, { capacity: 5 });
      await enroll(a, closed.id).expect(200);
      await prisma.trainingSession.update({
        where: { id: closed.id },
        data: { deadline: new Date(Date.now() - 1000) },
      });
      await enroll(b, closed.id).expect(409);
      await send(a, 'post', '/training/sessions/' + closed.id + '/unenroll').expect(409);
      const finished = await newSession(courseId);
      await prisma.trainingSession.update({
        where: { id: finished.id },
        data: { startsAt: inDays(-2), endsAt: inDays(-2, 17), deadline: inDays(-3) },
      });
      await enroll(b, finished.id).expect(409);
    });
  });

  describe('responsable : modifier, annuler, inscrits, présence, export (FOR-04, FOR-05, FOR-08)', () => {
    it('augmenter la capacité promeut la liste d’attente ; la descendre sous les inscrits est refusé', async () => {
      const s = await newSession(courseId, { capacity: 1 });
      await enroll(a, s.id).expect(200);
      await enroll(b, s.id).expect(200);
      await send(manager, 'patch', '/training/sessions/' + s.id, { capacity: 2 }).expect(200);
      const rows = await prisma.trainingEnrollment.findMany({ where: { sessionId: s.id } });
      expect(rows.map((r) => r.status).sort()).toEqual(['enrolled', 'enrolled']);
      await send(manager, 'patch', '/training/sessions/' + s.id, { capacity: 1 }).expect(409);
      await send(manager, 'patch', '/training/sessions/' + s.id, {}).expect(400);
    });

    it('changer l’horaire prévient les inscrits ; annuler la session prévient inscrits et liste d’attente', async () => {
      const s = await newSession(courseId, { capacity: 1 });
      await enroll(a, s.id).expect(200);
      await enroll(b, s.id).expect(200);
      await send(manager, 'patch', '/training/sessions/' + s.id, {
        startsAt: inDays(10, 10).toISOString(),
      }).expect(200);
      expect((await notificationsOf(a.id, 'training.session-changed')).length).toBeGreaterThan(0);
      expect((await notificationsOf(b.id, 'training.session-changed')).length).toBeGreaterThan(0);
      await send(manager, 'post', '/training/sessions/' + s.id + '/cancel').expect(200);
      expect((await notificationsOf(a.id, 'training.session-cancelled')).length).toBeGreaterThan(0);
      expect((await notificationsOf(b.id, 'training.session-cancelled')).length).toBeGreaterThan(0);
      await send(manager, 'post', '/training/sessions/' + s.id + '/cancel').expect(409);
      await enroll(c, s.id).expect(409);
      await send(a, 'post', '/training/sessions/' + s.id + '/cancel').expect(403);
    });

    it('le responsable liste les inscrits, saisit la présence après le début, et exporte en CSV sûr', async () => {
      const s = await newSession(courseId, { capacity: 5 });
      await enroll(a, s.id).expect(200);
      await enroll(b, s.id).expect(200);
      const list = await manager.agent
        .get('/api/training/sessions/' + s.id + '/enrollments')
        .expect(200);
      expect(list.body.items).toHaveLength(2);
      expect(list.body.session.started).toBe(false);
      // Présence refusée avant le début.
      await send(manager, 'put', '/training/sessions/' + s.id + '/attendance', {
        entries: [{ userId: a.id, status: 'present' }],
      }).expect(409);
      await prisma.trainingSession.update({
        where: { id: s.id },
        data: { startsAt: inDays(-1), endsAt: inDays(-1, 17), deadline: inDays(-2) },
      });
      // Un non-inscrit n'a pas de présence.
      await send(manager, 'put', '/training/sessions/' + s.id + '/attendance', {
        entries: [{ userId: c.id, status: 'present' }],
      }).expect(400);
      await send(manager, 'put', '/training/sessions/' + s.id + '/attendance', {
        entries: [
          { userId: a.id, status: 'present' },
          { userId: b.id, status: 'absent' },
        ],
      }).expect(200);
      await prisma.user.update({ where: { id: a.id }, data: { lastName: '=CMD()' } });
      const csv = await manager.agent.get('/api/training/sessions/' + s.id + '/export').expect(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.headers['content-disposition']).toContain('attachment');
      expect(csv.text.startsWith('﻿Nom;Prénom;Courriel;Direction;Statut')).toBe(true);
      expect(csv.text).toContain("'=CMD()");
      expect(csv.text).toContain('Présent');
      expect(csv.text).toContain('Absent');
      await a.agent.get('/api/training/sessions/' + s.id + '/export').expect(403);
    });

    it('le rappel de la veille part une seule fois, aux inscrits seulement', async () => {
      const s = await newSession(courseId, { capacity: 1 });
      await enroll(a, s.id).expect(200);
      await enroll(b, s.id).expect(200); // attente
      const soon = new Date(Date.now() + 5 * 3_600_000);
      await prisma.trainingSession.update({
        where: { id: s.id },
        data: {
          startsAt: soon,
          endsAt: new Date(soon.getTime() + 3_600_000),
          deadline: new Date(Date.now() - 1000),
        },
      });
      const service = app.get(TrainingService);
      await service.sendReminders();
      await service.sendReminders();
      expect(await notificationsOf(a.id, 'training.reminder')).toHaveLength(1);
      expect(await notificationsOf(b.id, 'training.reminder')).toHaveLength(0);
    });

    it('l’accueil propose les prochaines formations', async () => {
      const home = await a.agent.get('/api/home').expect(200);
      expect(JSON.stringify(home.body)).toContain('training.upcoming');
    });

    it('le journal enregistre les actions, avec la formation', async () => {
      const rows = await prisma.auditLog.findMany({
        where: { action: { startsWith: 'training.' } },
        select: { action: true },
      });
      const set = new Set(rows.map((x) => x.action));
      for (const action of [
        'training.course_created',
        'training.course_updated',
        'training.session_created',
        'training.session_updated',
        'training.session_cancelled',
        'training.enrolled',
        'training.waitlisted',
        'training.unenrolled',
        'training.promoted',
        'training.attendance_recorded',
        'training.exported',
      ])
        expect(set.has(action), action).toBe(true);
    });
  });
});
