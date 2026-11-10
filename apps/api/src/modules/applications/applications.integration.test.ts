import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../core/database/prisma-client.js';
import { seedCore } from '../../core/database/seed-core.js';
import { JobQueue } from '../../core/jobs/job-queue.service.js';
import { discoverModules } from '../../core/modules/discovery.js';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';

type Session = Awaited<ReturnType<typeof loginAs>> & { id: string };

describe.skipIf(!TEST_DATABASE_URL)('Applications DSSI (EF-50 à EF-55)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let jobs: JobQueue;
  let admin: Session, agent: Session, other: Session;
  let domainId: string;

  const session = async (roles: string[]): Promise<Session> => {
    const user = await createUser(prisma, roles);
    return { ...(await loginAs(app, user)), id: user.id };
  };
  const post = (s: Session, url: string, body: object) =>
    s.agent.post(url).set('x-csrf-token', s.csrf).send(body);
  const patch = (s: Session, url: string, body: object) =>
    s.agent.patch(url).set('x-csrf-token', s.csrf).send(body);
  const unique = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8)}`;
  const newApp = async (extra: Record<string, unknown> = {}) =>
    (
      await post(admin, '/api/applications', {
        name: unique('App'),
        abbreviation: 'AP',
        domainId,
        description: 'Une application de test.',
        service: 'Direction des systèmes d’information',
        url: 'https://rh.intranet.example.test/',
        ...extra,
      }).expect(201)
    ).body as { id: string; name: string };

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules());
    jobs = app.get(JobQueue);
    [admin, agent, other] = await Promise.all([
      session(['admin']),
      session(['agent']),
      session(['agent', 'contributor']),
    ]);
    domainId = (await prisma.category.findFirstOrThrow({ where: { kind: 'application' } })).id;
  });
  afterAll(async () => {
    await prisma?.applicationsIdea.deleteMany({});
    await app?.close();
    await prisma?.$disconnect();
  });

  it('crée les quatre domaines de départ', async () => {
    const res = await agent.agent.get('/api/applications/domains').expect(200);
    expect(res.body.items.map((d: { name: string }) => d.name)).toEqual(
      expect.arrayContaining([
        'Administration',
        'Suivi et pilotage',
        'Ressources humaines',
        'Support',
      ]),
    );
  });

  it('seul l’administrateur crée ou modifie une fiche ; l’adresse reste invisible des agents', async () => {
    await post(agent, '/api/applications', {
      name: 'X',
      abbreviation: 'XX',
      domainId,
      description: 'Interdit.',
      service: 'Service',
      url: 'https://x.example.test/',
    }).expect(403);
    const created = await newApp();
    await patch(agent, `/api/applications/${created.id}`, { visible: false }).expect(403);
    const seen = (await agent.agent.get('/api/applications').expect(200)).body.items.find(
      (a: { id: string }) => a.id === created.id,
    );
    expect(seen).toBeDefined();
    expect(seen.url).toBeUndefined();
    const asAdmin = (await admin.agent.get('/api/applications').expect(200)).body.items.find(
      (a: { id: string }) => a.id === created.id,
    );
    expect(asAdmin.url).toBe('https://rh.intranet.example.test/');
    // Un visiteur lit les fiches (AD-11).
    await request(app.getHttpServer()).get('/api/applications').expect(200);
    await request(app.getHttpServer()).post('/api/applications').send({}).expect(401);
  });

  it('refuse une adresse qui n’est pas http ou https, ou qui contient un mot de passe (ES-04)', async () => {
    for (const url of [
      'javascript:alert(1)',
      'data:text/html,x',
      'ftp://x.example.test/',
      'https://u:p@x.example.test/',
      'pas une adresse',
    ]) {
      await post(admin, '/api/applications', {
        name: unique('Mauvaise'),
        abbreviation: 'MA',
        domainId,
        description: 'Adresse refusée.',
        service: 'Service',
        url,
      }).expect(400);
    }
    const created = await newApp();
    await patch(admin, `/api/applications/${created.id}`, {
      guideUrl: 'javascript:alert(1)',
    }).expect(400);
    await patch(admin, `/api/applications/${created.id}`, {
      guideUrl: 'https://documents.intranet.example.test/guide.pdf',
    }).expect(200);
  });

  it('le clic est compté puis redirigé vers l’adresse, sans connexion requise', async () => {
    const created = await newApp({ url: 'https://paie.intranet.example.test/connexion' });
    const res = await agent.agent
      .get(`/api/applications/${created.id}/open`)
      .redirects(0)
      .expect(302);
    expect(res.headers.location).toBe('https://paie.intranet.example.test/connexion');
    await agent.agent.get(`/api/applications/${created.id}/open`).redirects(0).expect(302);
    // Ouvert à tous : un visiteur non connecté est redirigé aussi, et le clic est compté.
    const anonymous = await request(app.getHttpServer())
      .get(`/api/applications/${created.id}/open`)
      .redirects(0)
      .expect(302);
    expect(anonymous.headers.location).toBe('https://paie.intranet.example.test/connexion');
    const listed = (await admin.agent.get('/api/applications').expect(200)).body.items.find(
      (a: { id: string }) => a.id === created.id,
    );
    expect(listed.clicks).toBe(3);
  });

  it('une application en maintenance ne s’ouvre pas, même si l’adresse est devinée (EF-53)', async () => {
    const created = await newApp({ status: 'maintenance' });
    await agent.agent.get(`/api/applications/${created.id}/open`).redirects(0).expect(403);
    const count = await prisma.applicationsUsage.count({ where: { appId: created.id } });
    expect(count).toBe(0);
    const listed = (await agent.agent.get('/api/applications').expect(200)).body.items.find(
      (a: { id: string }) => a.id === created.id,
    );
    expect(listed.status).toBe('maintenance');
  });

  it('masquer une fiche la retire aux agents, pas à l’administrateur (EF-54)', async () => {
    const created = await newApp();
    await patch(admin, `/api/applications/${created.id}`, { visible: false }).expect(200);
    const ids = async (s: Session) =>
      ((await s.agent.get('/api/applications').expect(200)).body.items as { id: string }[]).map(
        (a) => a.id,
      );
    expect(await ids(agent)).not.toContain(created.id);
    expect(await ids(admin)).toContain(created.id);
    await agent.agent.get(`/api/applications/${created.id}/open`).redirects(0).expect(404);
  });

  it('l’ordre d’affichage et le filtre par domaine sont respectés (EF-50)', async () => {
    const domain = (
      await post(admin, '/api/applications/domains', { name: unique('Dom') }).expect(201)
    ).body as { id: string };
    const second = await newApp({ domainId: domain.id, sortOrder: 20, name: unique('B') });
    const first = await newApp({ domainId: domain.id, sortOrder: 10, name: unique('Z') });
    const list = (await agent.agent.get(`/api/applications?domain=${domain.id}`).expect(200)).body
      .items;
    expect(list.map((a: { id: string }) => a.id)).toEqual([first.id, second.id]);
    await admin.agent
      .delete(`/api/applications/domains/${domain.id}`)
      .set('x-csrf-token', admin.csrf)
      .expect(409);
    await post(agent, '/api/applications/domains', { name: 'Pirate' }).expect(403);
  });

  it('idées : l’agent propose, l’administrateur est notifié, répond, et l’auteur est notifié (EF-55)', async () => {
    const created = (
      await post(agent, '/api/applications/ideas', {
        title: 'Application de suivi des missions',
        description: 'Pour suivre les ordres de mission de bout en bout.',
      }).expect(201)
    ).body as { id: string; status: string };
    expect(created.status).toBe('received');
    await jobs.drain();
    expect(
      await prisma.notification.count({ where: { userId: admin.id, type: 'applications.idea' } }),
    ).toBeGreaterThan(0);

    const mine = (await agent.agent.get('/api/applications/ideas').expect(200)).body;
    expect(mine.items.map((r: { id: string }) => r.id)).toContain(created.id);
    const others = (await other.agent.get('/api/applications/ideas').expect(200)).body;
    expect(others.items.map((r: { id: string }) => r.id)).not.toContain(created.id);
    await patch(other, `/api/applications/ideas/${created.id}`, { status: 'accepted' }).expect(403);

    const answered = (
      await patch(admin, `/api/applications/ideas/${created.id}`, {
        status: 'studying',
        response: 'Étudiée au prochain comité.',
      }).expect(200)
    ).body;
    expect(answered).toMatchObject({ status: 'studying', author: 'Awa DIOP' });
    const notes = await prisma.notification.findMany({
      where: { userId: agent.id, type: 'applications.idea-answered' },
    });
    expect(notes).toHaveLength(1);
    expect(notes[0]!.content).toContain('en étude');
    await post(agent, '/api/applications/ideas', { title: 'ab', description: 'court' }).expect(400);
  });

  it('les actions sensibles sont tracées au journal d’audit', async () => {
    const created = await newApp();
    await patch(admin, `/api/applications/${created.id}`, { status: 'test' }).expect(200);
    const actions = (await prisma.auditLog.findMany({ where: { objectId: created.id } })).map(
      (a) => a.action,
    );
    expect(actions).toEqual(
      expect.arrayContaining(['applications.created', 'applications.updated']),
    );
  });
});
