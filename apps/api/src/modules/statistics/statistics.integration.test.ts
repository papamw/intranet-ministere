import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

const PDF = readFileSync(join(import.meta.dirname, '../../../test/fixtures/sample.pdf'));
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

describe.skipIf(!TEST_DATABASE_URL)('module Statistiques', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let jobs: JobQueue;
  let reader: Session, statistician: Session, editor: Session, admin: Session;

  const session = async (roles: string[]): Promise<Session> => {
    const user = await createUser(prisma, roles);
    return { ...(await loginAs(app, user)), id: user.id };
  };
  const anon = () => request(app.getHttpServer());
  const send = (s: Session, method: 'post' | 'patch' | 'delete', path: string, body?: object) => {
    const r = s.agent[method](`/api/statistics${path}`).set('X-CSRF-Token', s.csrf);
    return body === undefined ? r : r.send(body);
  };
  const tag = () => Math.random().toString(36).slice(2, 8);
  const draft = async (extra: Record<string, unknown> = {}) =>
    (
      await send(statistician, 'post', '/publications', {
        title: `Trafic ${tag()}`,
        kind: 'report',
        summary: 'Comptages du réseau routier classé.',
        year: 2025,
        ...extra,
      }).expect(201)
    ).body as { id: string; title: string };
  const attach = (s: Session, id: string, content: Buffer | string, name = 'trafic.pdf') =>
    s.agent
      .post(`/api/statistics/publications/${id}/file`)
      .set('X-CSRF-Token', s.csrf)
      .attach('file', Buffer.from(content), name);
  const scanAll = async () => {
    await prisma.job.updateMany({
      where: { type: SCAN_JOB, status: 'pending' },
      data: { runAt: new Date() },
    });
    await jobs.drain();
  };
  const published = async (extra: Record<string, unknown> = {}) => {
    const p = await draft(extra);
    await attach(statistician, p.id, PDF).expect(201);
    await scanAll();
    await send(statistician, 'post', `/publications/${p.id}/publish`).expect(200);
    return p;
  };

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules(), {
      overrides: [{ provide: VirusScanner, useValue: new FakeScanner() }],
    });
    jobs = app.get(JobQueue);
    [reader, statistician, editor, admin] = await Promise.all([
      session(['agent']),
      session(['agent']),
      session(['agent', 'editor']),
      session(['agent', 'admin']),
    ]);
    await send(admin, 'post', '/managers', { userId: statistician.id }).expect(200);
  });
  afterAll(async () => {
    await prisma?.job.deleteMany({ where: { type: SCAN_JOB, status: 'pending' } });
    await app.close();
    await prisma.$disconnect();
  });

  describe('lecture libre', () => {
    it('un visiteur lit, cherche et télécharge une publication ; le téléchargement est compté', async () => {
      const p = await published();
      const list = await anon().get('/api/statistics/publications?pageSize=50').expect(200);
      expect(list.body.items.map((i: { id: string }) => i.id)).toContain(p.id);
      const detail = await anon().get(`/api/statistics/publications/${p.id}`).expect(200);
      expect(detail.body.abilities.manage).toBe(false);
      expect(detail.body).not.toHaveProperty('downloads');
      expect(detail.body.file).not.toHaveProperty('scanStatus');
      await anon().get(`/api/statistics/publications/${p.id}/file`).expect(200);
      await anon().get('/api/statistics/years').expect(200);
      expect((await anon().get('/api/statistics/me').expect(200)).body).toEqual({
        manage: false,
        administer: false,
      });
      const found = await anon()
        .get(`/api/search?q=${p.title.split(' ')[1]}`)
        .expect(200);
      expect(JSON.stringify(found.body)).toContain(`/statistiques/${p.id}`);
      // La ligne du compteur est écrite après la réponse.
      await expect
        .poll(
          async () =>
            (await prisma.statisticsPublication.findUnique({ where: { id: p.id } }))!.downloads,
        )
        .toBe(1);
    });

    it('un brouillon est invisible : 404 pour un visiteur, un agent et un éditeur', async () => {
      const p = await draft();
      await attach(statistician, p.id, PDF).expect(201);
      await scanAll();
      await anon().get(`/api/statistics/publications/${p.id}`).expect(404);
      await anon().get(`/api/statistics/publications/${p.id}/file`).expect(404);
      await reader.agent.get(`/api/statistics/publications/${p.id}`).expect(404);
      await editor.agent.get(`/api/statistics/publications/${p.id}`).expect(404);
      await reader.agent.get('/api/statistics/publications?scope=drafts').expect(403);
      const found = await reader.agent.get(`/api/search?q=${p.title.split(' ')[1]}`).expect(200);
      expect(JSON.stringify(found.body)).not.toContain(p.id);
      await statistician.agent.get(`/api/statistics/publications/${p.id}`).expect(200);
    });
  });

  describe('droits de gestion', () => {
    const body = { title: 'Titre correct', kind: 'note', summary: 'Résumé correct' };

    it('un visiteur ne peut rien modifier', async () => {
      await anon().post('/api/statistics/publications').send(body).expect(401);
      await anon().get('/api/statistics/managers').expect(401);
    });

    it('un agent ou un éditeur non désigné ne gère rien', async () => {
      const p = await published();
      for (const s of [reader, editor]) {
        await send(s, 'post', '/publications', body).expect(403);
        await send(s, 'patch', `/publications/${p.id}`, { title: 'Autre titre' }).expect(403);
        await send(s, 'post', `/publications/${p.id}/unpublish`).expect(403);
        await send(s, 'delete', `/publications/${p.id}`).expect(403);
        await attach(s, p.id, PDF).expect(403);
      }
    });

    it('seul l’administrateur désigne les responsables ; le retrait prend effet immédiatement', async () => {
      const other = await session(['agent']);
      await send(statistician, 'post', '/managers', { userId: other.id }).expect(403);
      await statistician.agent.get('/api/statistics/managers').expect(403);
      await statistician.agent.get('/api/statistics/candidates?q=ab').expect(403);

      const user = (await prisma.user.findUnique({ where: { id: other.id } }))!;
      const candidates = await admin.agent
        .get(`/api/statistics/candidates?q=${encodeURIComponent(user.employeeNumber)}`)
        .expect(200);
      expect(candidates.body.items.map((i: { id: string }) => i.id)).toEqual([other.id]);
      const added = await send(admin, 'post', '/managers', { userId: other.id }).expect(200);
      expect(added.body.items.map((i: { id: string }) => i.id)).toContain(other.id);
      await send(other, 'post', '/publications', body).expect(201);

      await send(admin, 'delete', `/managers/${other.id}`).expect(204);
      await send(other, 'post', '/publications', body).expect(403);
      await send(admin, 'delete', `/managers/${other.id}`).expect(404);
      const log = await prisma.auditLog.findMany({
        where: { objectType: 'statistics', objectId: other.id },
        select: { action: true },
      });
      expect(log.map((l) => l.action).sort()).toEqual([
        'statistics.manager_added',
        'statistics.manager_removed',
      ]);
    });

    it('refuse de désigner un agent inconnu', async () => {
      await send(admin, 'post', '/managers', {
        userId: '00000000-0000-4000-8000-000000000000',
      }).expect(400);
    });
  });

  describe('cycle d’une publication', () => {
    it('exige un fichier analysé et sain pour publier', async () => {
      const p = await draft();
      await send(statistician, 'post', `/publications/${p.id}/publish`).expect(409);
      await attach(statistician, p.id, PDF).expect(201);
      await send(statistician, 'post', `/publications/${p.id}/publish`).expect(409);
      await scanAll();
      await send(statistician, 'post', `/publications/${p.id}/publish`).expect(200);
      await attach(statistician, p.id, PDF).expect(409);
      await send(statistician, 'delete', `/publications/${p.id}`).expect(409);
      await send(statistician, 'post', `/publications/${p.id}/unpublish`).expect(200);
      await anon().get(`/api/statistics/publications/${p.id}`).expect(404);
      await send(statistician, 'delete', `/publications/${p.id}`).expect(204);
    });

    it('un fichier infecté n’est servi à personne et ne se publie pas', async () => {
      const p = await draft();
      await attach(statistician, p.id, EICAR, 'virus.txt').expect(201);
      await scanAll();
      await send(statistician, 'post', `/publications/${p.id}/publish`).expect(409);
      await statistician.agent.get(`/api/statistics/publications/${p.id}/file`).expect(404);
    });

    it('valide la saisie', async () => {
      await send(statistician, 'post', '/publications', {
        title: 'x',
        kind: 'x',
        summary: '',
        year: 12,
      }).expect(400);
    });
  });
});
