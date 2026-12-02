import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../core/database/prisma-client.js';
import { seedCore } from '../../core/database/seed-core.js';
import { discoverModules } from '../../core/modules/discovery.js';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';

type Session = Awaited<ReturnType<typeof loginAs>> & { id: string };

/** Un jour ouvré à 7 jours d'ici, en UTC (Africa/Dakar = UTC+0) : toujours dans le futur. */
const base = new Date();
base.setUTCDate(base.getUTCDate() + 7);
while ([0, 6].includes(base.getUTCDay())) base.setUTCDate(base.getUTCDate() + 1);
const DAY = base.toISOString().slice(0, 10);
const at = (hhmm: string, day = DAY) => `${day}T${hhmm}:00.000Z`;

describe.skipIf(!TEST_DATABASE_URL)('Réservation de salles (SAL-01 à SAL-04, SAL-07)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let agent: Session, other: Session, manager: Session;
  let room: { id: string; name: string };
  const tag = Math.random().toString(36).slice(2, 8);

  const session = async (roles: string[]): Promise<Session> => {
    const user = await createUser(prisma, roles);
    return { ...(await loginAs(app, user)), id: user.id };
  };
  const send = (s: Session, method: 'post' | 'patch', path: string, body?: object) => {
    const r = s.agent[method](`/api${path}`).set('X-CSRF-Token', s.csrf);
    return body === undefined ? r : r.send(body);
  };
  const book = (s: Session, extra: Record<string, unknown> = {}, roomId = room.id) =>
    send(s, 'post', '/rooms/bookings', {
      roomId,
      title: 'Réunion de service',
      startsAt: at('09:00'),
      endsAt: at('10:00'),
      attendees: 4,
      ...extra,
    });
  const newRoom = async (name: string, capacity = 10) =>
    (
      await send(manager, 'post', '/rooms', {
        name,
        building: 'A',
        capacity,
        equipment: [],
      }).expect(201)
    ).body as { id: string; name: string };

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules());
    [agent, other, manager] = await Promise.all([
      session(['agent']),
      session(['agent']),
      session(['editor']),
    ]);
    room = await newRoom(`Salle ${tag}`, 10);
  });
  afterAll(async () => {
    await prisma?.roomsBooking.deleteMany({});
    await prisma?.roomsRoom.deleteMany({});
    await app?.close();
    await prisma?.$disconnect();
  });

  describe('accès et catalogue (SAL-01)', () => {
    it('un visiteur n’a aucun accès', async () => {
      await request(app.getHttpServer()).get('/api/rooms').expect(401);
      await request(app.getHttpServer()).get(`/api/rooms/availability?date=${DAY}`).expect(401);
    });

    it('un agent liste les salles actives mais ne peut pas les gérer (403)', async () => {
      const res = await agent.agent.get('/api/rooms').expect(200);
      expect(res.body.items.map((r: { id: string }) => r.id)).toContain(room.id);
      await send(agent, 'post', '/rooms', { name: 'X salle', building: 'A', capacity: 5 }).expect(
        403,
      );
      await send(agent, 'patch', `/rooms/${room.id}`, { capacity: 3 }).expect(403);
    });

    it('un gestionnaire crée, modifie, désactive ; nom unique ; une salle désactivée disparaît pour l’agent', async () => {
      await send(manager, 'post', '/rooms', {
        name: `Salle ${tag}`,
        building: 'A',
        capacity: 5,
      }).expect(409);
      await send(manager, 'post', '/rooms', {
        name: 'Sans capacité',
        building: 'A',
        capacity: 0,
      }).expect(400);
      const r = await newRoom(`Temp ${tag}`, 6);
      await send(manager, 'patch', `/rooms/${r.id}`, {
        capacity: 8,
        equipment: ['projector'],
      }).expect(200);
      await send(manager, 'patch', `/rooms/${r.id}`, { active: false }).expect(200);
      const forAgent = await agent.agent.get('/api/rooms').expect(200);
      expect(forAgent.body.items.map((x: { id: string }) => x.id)).not.toContain(r.id);
      const forManager = await manager.agent.get('/api/rooms').expect(200);
      expect(forManager.body.items.map((x: { id: string }) => x.id)).toContain(r.id);
      await book(agent, {}, r.id).expect(400);
    });
  });

  describe('règles de réservation (SAL-03)', () => {
    it('refuse : créneau non aligné, hors heures, trop long, trop de monde, passé, fin avant début', async () => {
      await book(agent, { startsAt: at('09:10'), endsAt: at('10:00') }).expect(400);
      await book(agent, { startsAt: at('07:30'), endsAt: at('08:30') }).expect(400);
      await book(agent, { startsAt: at('17:30'), endsAt: at('18:30') }).expect(400);
      await book(agent, { startsAt: at('08:00'), endsAt: at('13:00') }).expect(400);
      await book(agent, { attendees: 11 }).expect(400);
      await book(agent, { startsAt: at('10:00'), endsAt: at('09:00') }).expect(400);
      await book(agent, {
        startsAt: at('09:00', '2020-01-06'),
        endsAt: at('10:00', '2020-01-06'),
      }).expect(400);
      await book(agent, { endsAt: at('10:00', '2099-01-01') }).expect(400);
      await book(agent, { title: 'ab' }).expect(400);
      await book(agent, {}, '00000000-0000-4000-8000-000000000000').expect(404);
    });

    it('un chevauchement est refusé (409), un créneau contigu est accepté, une annulation libère le créneau', async () => {
      const first = await book(agent, { startsAt: at('09:00'), endsAt: at('10:00') }).expect(201);
      await book(other, { startsAt: at('09:30'), endsAt: at('10:30') }).expect(409);
      await book(other, { startsAt: at('08:30'), endsAt: at('09:30') }).expect(409);
      await book(other, { startsAt: at('09:00'), endsAt: at('10:00') }).expect(409);
      await book(other, { startsAt: at('10:00'), endsAt: at('11:00') }).expect(201);
      await book(other, { startsAt: at('08:00'), endsAt: at('09:00') }).expect(201);
      await send(agent, 'post', `/rooms/bookings/${first.body.id}/cancel`, {}).expect(200);
      await book(other, { startsAt: at('09:00'), endsAt: at('10:00') }).expect(201);
    });

    it('sous requêtes simultanées, une seule réservation du même créneau aboutit (contrainte de la base)', async () => {
      const r = await newRoom(`Concurrence ${tag}`, 10);
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          book(i % 2 ? agent : other, { startsAt: at('14:00'), endsAt: at('15:00') }, r.id),
        ),
      );
      const statuses = results.map((x) => x.status).sort();
      expect(statuses.filter((s) => s === 201)).toHaveLength(1);
      expect(statuses.filter((s) => s === 409)).toHaveLength(7);
      expect(
        await prisma.roomsBooking.count({ where: { roomId: r.id, status: 'confirmed' } }),
      ).toBe(1);
    });

    it('deux salles différentes peuvent être réservées au même moment', async () => {
      const a = await newRoom(`Parallèle A ${tag}`);
      const b = await newRoom(`Parallèle B ${tag}`);
      await book(agent, { startsAt: at('16:00'), endsAt: at('17:00') }, a.id).expect(201);
      await book(other, { startsAt: at('16:00'), endsAt: at('17:00') }, b.id).expect(201);
    });
  });

  describe('disponibilités (SAL-02) et confidentialité', () => {
    it('un autre agent ne voit que « occupée » ; le demandeur et le gestionnaire voient l’objet', async () => {
      const r = await newRoom(`Visibilité ${tag}`);
      const day = '2030-03-04';
      await book(
        agent,
        { title: 'Comité confidentiel', startsAt: at('09:00', day), endsAt: at('10:00', day) },
        r.id,
      ).expect(201);
      const busyOf = async (s: Session) => {
        const res = await s.agent.get(`/api/rooms/availability?date=${day}`).expect(200);
        return res.body.rooms.find((x: { id: string }) => x.id === r.id).busy as Record<
          string,
          unknown
        >[];
      };
      const asOther = await busyOf(other);
      expect(asOther).toHaveLength(1);
      expect(asOther[0]).toEqual({
        startsAt: at('09:00', day),
        endsAt: at('10:00', day),
        mine: false,
      });
      expect(JSON.stringify(asOther)).not.toContain('confidentiel');
      const asOwner = await busyOf(agent);
      expect(asOwner[0]).toMatchObject({ mine: true, title: 'Comité confidentiel' });
      const asManager = await busyOf(manager);
      expect(asManager[0]).toMatchObject({ title: 'Comité confidentiel', mine: false });
    });

    it('donne les heures d’ouverture, la durée maximale et refuse une date invalide', async () => {
      const res = await agent.agent.get(`/api/rooms/availability?date=${DAY}`).expect(200);
      expect(res.body).toMatchObject({ openHour: 8, closeHour: 18, maxHours: 4, slotMinutes: 30 });
      await agent.agent.get('/api/rooms/availability?date=2026-02-31').expect(400);
      await agent.agent.get('/api/rooms/availability?date=demain').expect(400);
    });
  });

  describe('modifier et annuler (SAL-04), journal (SAL-07)', () => {
    it('le demandeur modifie sa réservation ; celle d’autrui répond 404 ; le conflit est refusé', async () => {
      const r = await newRoom(`Modif ${tag}`);
      const mine = await book(agent, { startsAt: at('09:00'), endsAt: at('10:00') }, r.id).expect(
        201,
      );
      await book(other, { startsAt: at('11:00'), endsAt: at('12:00') }, r.id).expect(201);
      await send(other, 'patch', `/rooms/bookings/${mine.body.id}`, { title: 'Volée' }).expect(404);
      const ok = await send(agent, 'patch', `/rooms/bookings/${mine.body.id}`, {
        title: 'Nouvel objet',
        endsAt: at('10:30'),
      }).expect(200);
      expect(ok.body).toMatchObject({ title: 'Nouvel objet', endsAt: at('10:30') });
      await send(agent, 'patch', `/rooms/bookings/${mine.body.id}`, { endsAt: at('11:30') }).expect(
        409,
      );
      await send(agent, 'patch', `/rooms/bookings/${mine.body.id}`, {}).expect(400);
    });

    it('l’annulation par le demandeur n’exige pas de motif ; une seconde annulation donne 409', async () => {
      const r = await newRoom(`Annul ${tag}`);
      const b = await book(agent, {}, r.id).expect(201);
      await send(agent, 'post', `/rooms/bookings/${b.body.id}/cancel`).expect(200);
      await send(agent, 'post', `/rooms/bookings/${b.body.id}/cancel`).expect(409);
      await send(agent, 'patch', `/rooms/bookings/${b.body.id}`, { title: 'Réveil' }).expect(409);
    });

    it('un agent ne peut pas annuler la réservation d’autrui (404) ; un gestionnaire le peut avec un motif, notifié', async () => {
      const r = await newRoom(`Gestion ${tag}`);
      const b = await book(agent, {}, r.id).expect(201);
      await send(other, 'post', `/rooms/bookings/${b.body.id}/cancel`, {
        reason: 'Je veux la salle',
      }).expect(404);
      await send(manager, 'post', `/rooms/bookings/${b.body.id}/cancel`, {}).expect(400);
      await send(manager, 'post', `/rooms/bookings/${b.body.id}/cancel`, {
        reason: 'Travaux de peinture',
      }).expect(200);
      const notes = await prisma.notification.findMany({
        where: { userId: agent.id, type: 'rooms.cancelled' },
      });
      expect(notes.length).toBeGreaterThan(0);
      expect(JSON.stringify(notes)).toContain('Travaux de peinture');
      await book(other, {}, r.id).expect(201);
    });

    it('« Mes réservations » ne montre que les miennes, annulées comprises', async () => {
      const res = await agent.agent.get('/api/rooms/bookings/mine').expect(200);
      expect(res.body.items.length).toBeGreaterThan(0);
      const mine = await prisma.roomsBooking.findMany({ where: { userId: agent.id } });
      const ids = new Set(mine.map((m) => m.id));
      for (const it of res.body.items) expect(ids.has(it.id)).toBe(true);
      expect(res.body.items.some((i: { status: string }) => i.status === 'cancelled')).toBe(true);
    });

    it('le journal enregistre création, modification et annulation, avec la salle', async () => {
      const actions = await prisma.auditLog.findMany({
        where: { action: { startsWith: 'rooms.' } },
        select: { action: true },
      });
      const set = new Set(actions.map((a) => a.action));
      for (const a of [
        'rooms.room_created',
        'rooms.room_updated',
        'rooms.booking_created',
        'rooms.booking_updated',
        'rooms.booking_cancelled',
      ])
        expect(set.has(a), a).toBe(true);
      const cancelled = await prisma.auditLog.findFirst({
        where: {
          action: 'rooms.booking_cancelled',
          details: { path: ['byManager'], equals: true },
        },
      });
      expect(JSON.stringify(cancelled?.details)).toContain('Travaux de peinture');
    });
  });
});
