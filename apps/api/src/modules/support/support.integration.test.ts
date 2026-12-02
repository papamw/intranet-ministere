import 'reflect-metadata';
import type { Readable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../core/database/prisma-client.js';
import { seedCore } from '../../core/database/seed-core.js';
import { SCAN_JOB } from '../../core/files/files.service.js';
import { VirusScanner, type ScanVerdict } from '../../core/files/virus-scanner.js';
import { JobQueue } from '../../core/jobs/job-queue.service.js';
import { discoverModules } from '../../core/modules/discovery.js';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';

const EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join(
  '',
);

class FakeScanner extends VirusScanner {
  async scan(data: Readable): Promise<ScanVerdict> {
    const chunks: Buffer[] = [];
    for await (const c of data) chunks.push(Buffer.from(c as Buffer));
    return Buffer.concat(chunks).includes('EICAR-STANDARD-ANTIVIRUS-TEST-FILE')
      ? { infected: true, signature: 'Eicar-Test-Signature' }
      : { infected: false };
  }
  async ping() {
    return true;
  }
}

type Session = Awaited<ReturnType<typeof loginAs>> & { id: string };

describe.skipIf(!TEST_DATABASE_URL)('module Support informatique (SUP-01 à SUP-08)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let jobs: JobQueue;
  let agent: Session, other: Session, tech: Session, tech2: Session, admin: Session;

  const session = async (roles: string[]): Promise<Session> => {
    const user = await createUser(prisma, roles);
    return { ...(await loginAs(app, user)), id: user.id };
  };
  const send = (s: Session, path: string, body?: object) => {
    const r = s.agent.post(`/api${path}`).set('X-CSRF-Token', s.csrf);
    return body === undefined ? r : r.send(body);
  };
  const open = async (s: Session, extra: Record<string, unknown> = {}) =>
    (
      await send(s, '/support/tickets', {
        title: `Imprimante ${Math.random().toString(36).slice(2, 8)}`,
        category: 'workstation',
        description: 'L’imprimante du couloir ne répond plus.',
        ...extra,
      }).expect(201)
    ).body;
  const notificationsOf = (userId: string, type: string) =>
    prisma.notification.findMany({ where: { userId, type } });

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules(), {
      overrides: [{ provide: VirusScanner, useValue: new FakeScanner() }],
    });
    jobs = app.get(JobQueue);
    [agent, other, tech, tech2, admin] = await Promise.all([
      session(['agent']),
      session(['agent']),
      session(['agent', 'editor']),
      session(['agent', 'editor']),
      session(['agent', 'admin']),
    ]);
  });
  const scanAll = async () => {
    await prisma.job.updateMany({
      where: { type: SCAN_JOB, status: 'pending' },
      data: { runAt: new Date() },
    });
    await jobs.drain();
  };
  afterAll(async () => {
    // Les analyses en attente pointent vers un dossier temporaire supprimé : on les retire pour les autres fichiers de test.
    await prisma?.job.deleteMany({ where: { type: SCAN_JOB, status: 'pending' } });
    await app.close();
    await prisma.$disconnect();
  });

  describe('accès (ES-03)', () => {
    it('refuse un visiteur non connecté', async () => {
      const anon = request(app.getHttpServer());
      await anon.get('/api/support/tickets').expect(401);
      await anon.post('/api/support/tickets').send({}).expect(401);
    });

    it('un agent crée une demande et la retrouve dans « mes demandes » ; elle est numérotée', async () => {
      const a = await open(agent);
      const b = await open(agent);
      expect(a.reference).toMatch(/^S-\d{4}-\d{4}$/);
      expect(a.status).toBe('new');
      expect(a.urgency).toBe('normal');
      const [, yearA, nA] = /^S-(\d{4})-(\d{4})$/.exec(a.reference)!;
      const [, yearB, nB] = /^S-(\d{4})-(\d{4})$/.exec(b.reference)!;
      expect(yearB).toBe(yearA);
      expect(Number(nB)).toBe(Number(nA) + 1);
      const mine = (await agent.agent.get('/api/support/tickets').expect(200)).body;
      expect(mine.items.map((t: { id: string }) => t.id)).toEqual(
        expect.arrayContaining([a.id, b.id]),
      );
    });

    it('valide la saisie', async () => {
      await send(agent, '/support/tickets', { title: 'x', category: 'x', description: '' }).expect(
        400,
      );
      await send(agent, '/support/tickets', {
        title: 'Titre correct',
        category: 'workstation',
        description: 'Description correcte',
        extra: 1,
      }).expect(400);
    });

    it('« toutes les demandes » est réservé aux techniciens', async () => {
      await agent.agent.get('/api/support/tickets?scope=all').expect(403);
      const mine = await open(agent);
      const all = (await tech.agent.get('/api/support/tickets?scope=all&pageSize=50').expect(200))
        .body;
      expect(all.items.map((t: { id: string }) => t.id)).toContain(mine.id);
      await agent.agent.get('/api/support/assignees').expect(403);
    });
  });

  describe('confidentialité', () => {
    it('un agent ne voit pas la demande d’un autre : 404, ni en lecture, ni en réponse, ni en statut', async () => {
      const t = await open(agent);
      await other.agent.get(`/api/support/tickets/${t.id}`).expect(404);
      await send(other, `/support/tickets/${t.id}/messages`, { body: 'intrus' }).expect(404);
      await send(other, `/support/tickets/${t.id}/status`, { status: 'closed' }).expect(404);
      const others = (await other.agent.get('/api/support/tickets').expect(200)).body;
      expect(others.items.map((x: { id: string }) => x.id)).not.toContain(t.id);
    });

    it('la note interne n’est visible que des techniciens', async () => {
      const t = await open(agent);
      await send(tech, `/support/tickets/${t.id}/messages`, {
        body: 'Note : disque HS probable',
        internal: true,
      }).expect(201);
      await send(tech, `/support/tickets/${t.id}/messages`, { body: 'Nous regardons.' }).expect(
        201,
      );
      const seenByAgent = (await agent.agent.get(`/api/support/tickets/${t.id}`).expect(200)).body;
      expect(seenByAgent.messages.map((m: { body: string }) => m.body)).toEqual([
        'Nous regardons.',
      ]);
      const seenByTech = (await tech.agent.get(`/api/support/tickets/${t.id}`).expect(200)).body;
      expect(seenByTech.messages).toHaveLength(2);
      // Un agent ne peut pas écrire de note interne.
      await send(agent, `/support/tickets/${t.id}/messages`, { body: 'x', internal: true }).expect(
        403,
      );
    });

    it('l’accès d’un technicien à la demande d’autrui est tracé au journal (SUP-06)', async () => {
      const t = await open(agent);
      await tech.agent.get(`/api/support/tickets/${t.id}`).expect(200);
      const entry = await prisma.auditLog.findFirst({
        where: { action: 'support.viewed', objectId: t.id, userId: tech.id },
      });
      expect(entry).not.toBeNull();
      // Le demandeur qui consulte sa propre demande ne génère pas d'entrée.
      await agent.agent.get(`/api/support/tickets/${t.id}`).expect(200);
      expect(
        await prisma.auditLog.count({
          where: { action: 'support.viewed', objectId: t.id, userId: agent.id },
        }),
      ).toBe(0);
    });
  });

  describe('traitement', () => {
    it('suit le cycle : réponse, attente, reprise, résolution, fermeture, réouverture', async () => {
      const t = await open(agent);
      // La réponse d'un technicien passe la demande « en cours » et notifie le demandeur.
      let d = (
        await send(tech, `/support/tickets/${t.id}/messages`, { body: 'Bonjour.' }).expect(201)
      ).body;
      expect(d.status).toBe('in_progress');
      expect((await notificationsOf(agent.id, 'support.replied')).length).toBeGreaterThan(0);

      d = (
        await send(tech, `/support/tickets/${t.id}/status`, { status: 'waiting_requester' }).expect(
          200,
        )
      ).body;
      expect(d.status).toBe('waiting_requester');
      expect((await notificationsOf(agent.id, 'support.status')).length).toBeGreaterThan(0);

      // La réponse du demandeur reprend le traitement.
      d = (
        await send(agent, `/support/tickets/${t.id}/messages`, {
          body: 'Voici la précision.',
        }).expect(201)
      ).body;
      expect(d.status).toBe('in_progress');

      d = (await send(tech, `/support/tickets/${t.id}/status`, { status: 'resolved' }).expect(200))
        .body;
      expect(d.status).toBe('resolved');
      expect(d.resolvedAt).not.toBeNull();

      d = (await send(agent, `/support/tickets/${t.id}/status`, { status: 'closed' }).expect(200))
        .body;
      expect(d.status).toBe('closed');
      expect(d.closedAt).not.toBeNull();

      // Fermée : un technicien ne répond plus ; le demandeur la rouvre en répondant.
      await send(tech, `/support/tickets/${t.id}/messages`, { body: 'Encore ?' }).expect(409);
      d = (
        await send(agent, `/support/tickets/${t.id}/messages`, {
          body: 'Le problème revient.',
        }).expect(201)
      ).body;
      expect(d.status).toBe('in_progress');
      expect(d.closedAt).toBeNull();
    });

    it('le demandeur ne peut que fermer sa demande ; un statut identique est refusé', async () => {
      const t = await open(agent);
      await send(agent, `/support/tickets/${t.id}/status`, { status: 'resolved' }).expect(403);
      await send(agent, `/support/tickets/${t.id}/status`, { status: 'new' }).expect(403);
      await send(tech, `/support/tickets/${t.id}/status`, { status: 'new' }).expect(409);
      await send(tech, `/support/tickets/${t.id}/status`, { status: 'bidon' }).expect(400);
    });

    it('attribue à un technicien : passe en cours, notifie, refuse un non-technicien', async () => {
      const t = await open(agent);
      const list = (await tech.agent.get('/api/support/assignees').expect(200)).body.items as {
        id: string;
      }[];
      expect(list.map((u) => u.id)).toEqual(expect.arrayContaining([tech.id, tech2.id, admin.id]));
      expect(list.map((u) => u.id)).not.toContain(agent.id);

      const d = (
        await send(tech, `/support/tickets/${t.id}/assign`, { assigneeId: tech2.id }).expect(200)
      ).body;
      expect(d.assignee.id).toBe(tech2.id);
      expect(d.status).toBe('in_progress');
      expect((await notificationsOf(tech2.id, 'support.assigned')).length).toBeGreaterThan(0);

      await send(tech, `/support/tickets/${t.id}/assign`, { assigneeId: agent.id }).expect(400);
      await send(agent, `/support/tickets/${t.id}/assign`, { assigneeId: tech.id }).expect(403);
      const filtered = (
        await tech.agent
          .get(`/api/support/tickets?scope=all&assignee=${tech2.id}&pageSize=50`)
          .expect(200)
      ).body;
      expect(filtered.items.map((x: { id: string }) => x.id)).toContain(t.id);
      const none = (
        await tech.agent.get('/api/support/tickets?scope=all&assignee=none&pageSize=50').expect(200)
      ).body;
      expect(none.items.map((x: { id: string }) => x.id)).not.toContain(t.id);
      await send(tech, `/support/tickets/${t.id}/assign`, { assigneeId: null }).expect(200);
    });

    it('notifie les techniciens à la création (urgence haute mentionnée), pas le demandeur', async () => {
      const t = await open(agent, {
        urgency: 'high',
        title: 'Messagerie HS pour toute la direction',
      });
      await jobs.drain();
      const notes = await notificationsOf(tech.id, 'support.created');
      expect(
        notes.some((n) => n.content.includes(t.reference) && n.content.includes('urgence haute')),
      ).toBe(true);
      expect(await notificationsOf(agent.id, 'support.created')).toHaveLength(0);
    });

    it('journalise la création, la réponse, l’attribution et le changement de statut (SUP-06)', async () => {
      const t = await open(agent);
      await send(tech, `/support/tickets/${t.id}/messages`, { body: 'ok' }).expect(201);
      await send(tech, `/support/tickets/${t.id}/status`, { status: 'resolved' }).expect(200);
      const actions = (
        await prisma.auditLog.findMany({ where: { objectId: t.id }, select: { action: true } })
      ).map((e) => e.action);
      expect(actions).toEqual(
        expect.arrayContaining(['support.created', 'support.replied', 'support.status_changed']),
      );
    });
  });

  describe('recherche (SUP-08)', () => {
    it('un agent ne retrouve que ses demandes ; un technicien les retrouve toutes', async () => {
      const word = `zxqv${Math.random().toString(36).slice(2, 8)}`;
      const mine = await open(agent, { title: `Souris ${word}` });
      const theirs = await open(other, { title: `Clavier ${word}` });
      const ids = async (s: Session) =>
        (
          (await s.agent.get(`/api/search?q=${word}&type=support`).expect(200)).body as {
            groups: { type: string; hits: { id: string }[] }[];
          }
        ).groups
          .filter((g) => g.type === 'support')
          .flatMap((g) => g.hits.map((h) => h.id));
      const seenByAgent = await ids(agent);
      expect(seenByAgent).toContain(mine.id);
      expect(seenByAgent).not.toContain(theirs.id);
      const seenByTech = await ids(tech);
      expect(seenByTech).toEqual(expect.arrayContaining([mine.id, theirs.id]));
    });
  });

  describe('pièces jointes (SUP-01)', () => {
    it('reçoit un fichier ; il n’est servi à personne tant qu’il n’est pas analysé', async () => {
      const t = await open(agent);
      const up = await agent.agent
        .post(`/api/support/tickets/${t.id}/attachments`)
        .set('X-CSRF-Token', agent.csrf)
        .attach('file', Buffer.from('capture d’écran'), 'erreur.txt')
        .expect(201);
      expect(up.body.name).toBe('erreur.txt');
      expect(up.body.scanStatus).toBe('pending');
      const d = (await agent.agent.get(`/api/support/tickets/${t.id}`).expect(200)).body;
      expect(d.attachments).toHaveLength(1);
      await agent.agent.get(`/api/support/tickets/${t.id}/attachments/${up.body.id}`).expect(404);
      await tech.agent.get(`/api/support/tickets/${t.id}/attachments/${up.body.id}`).expect(404);
      // Un autre agent ne peut pas joindre de fichier à cette demande.
      await other.agent
        .post(`/api/support/tickets/${t.id}/attachments`)
        .set('X-CSRF-Token', other.csrf)
        .attach('file', Buffer.from('x'), 'x.txt')
        .expect(404);
    });

    it('après analyse : un fichier sain est servi au demandeur et au technicien seulement', async () => {
      const t = await open(agent);
      const up = await agent.agent
        .post(`/api/support/tickets/${t.id}/attachments`)
        .set('X-CSRF-Token', agent.csrf)
        .attach('file', Buffer.from('journal d’erreurs'), 'journal.txt')
        .expect(201);
      await scanAll();
      const path = `/api/support/tickets/${t.id}/attachments/${up.body.id}`;
      await agent.agent.get(path).expect(200);
      await tech.agent.get(path).expect(200);
      await other.agent.get(path).expect(404);
      const d = (await agent.agent.get(`/api/support/tickets/${t.id}`).expect(200)).body;
      expect(d.attachments[0].scanStatus).toBe('clean');
    });

    it('un fichier infecté est mis en quarantaine : servi à personne, le déposant est prévenu', async () => {
      const t = await open(agent);
      const up = await agent.agent
        .post(`/api/support/tickets/${t.id}/attachments`)
        .set('X-CSRF-Token', agent.csrf)
        .attach('file', Buffer.from(EICAR), 'virus.txt')
        .expect(201);
      await scanAll();
      const path = `/api/support/tickets/${t.id}/attachments/${up.body.id}`;
      for (const s of [agent, tech, admin]) await s.agent.get(path).expect(404);
      const d = (await agent.agent.get(`/api/support/tickets/${t.id}`).expect(200)).body;
      expect(d.attachments[0].scanStatus).toBe('infected');
      expect((await notificationsOf(agent.id, 'support.quarantined')).length).toBeGreaterThan(0);
    });
  });
});
