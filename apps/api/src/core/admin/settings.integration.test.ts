import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';
import { createPrismaClient, type PrismaClient } from '../database/prisma-client.js';
import { seedCore } from '../database/seed-core.js';
import { SCAN_JOB } from '../files/files.service.js';
import { VirusScanner, type ScanVerdict } from '../files/virus-scanner.js';
import { JobQueue } from '../jobs/job-queue.service.js';
import { discoverModules } from '../modules/discovery.js';
import { LOGO_SETTING } from './branding.service.js';

const FIXTURES = join(import.meta.dirname, '../../../test/fixtures');
const png = readFileSync(join(FIXTURES, 'sample.png'));
const pdf = readFileSync(join(FIXTURES, 'sample.pdf'));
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

type Session = Awaited<ReturnType<typeof loginAs>>;

describe.skipIf(!TEST_DATABASE_URL)('administration : paramètres et logo (EF-65)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let jobs: JobQueue;
  let admin: Session;
  let agent: Session;
  let initial: Record<string, unknown>;

  const patch = (s: Session, body: object) =>
    s.agent.patch('/api/admin/settings').set('x-csrf-token', s.csrf).send(body);
  const logo = (s: Session, content: Buffer, name: string) =>
    s.agent
      .post('/api/admin/settings/logo')
      .set('x-csrf-token', s.csrf)
      .attach('file', content, name);
  const scanAll = async () => {
    await prisma.job.updateMany({
      where: { type: SCAN_JOB, status: 'pending' },
      data: { runAt: new Date() },
    });
    await jobs.drain();
  };
  const branding = async () =>
    (await request(app.getHttpServer()).get('/api/branding').expect(200)).body;

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules(), {
      overrides: [{ provide: VirusScanner, useValue: new FakeScanner() }],
    });
    jobs = app.get(JobQueue);
    admin = await loginAs(app, await createUser(prisma, ['agent', 'admin']));
    agent = await loginAs(app, await createUser(prisma, ['agent']));
    initial = (await admin.agent.get('/api/admin/settings').expect(200)).body;
  });
  afterAll(async () => {
    // Les paramètres sont partagés avec les autres fichiers de test : on remet l'état d'origine.
    if (admin) {
      await patch(admin, {
        ministryName: initial.ministryName,
        sessionIdleMinutes: initial.sessionIdleMinutes,
        maxFileSizeMb: initial.maxFileSizeMb,
        allowedExtensions: initial.allowedExtensions,
      });
      await admin.agent.delete('/api/admin/settings/logo').set('x-csrf-token', admin.csrf);
    }
    await prisma?.job.deleteMany({ where: { type: SCAN_JOB, status: 'pending' } });
    await prisma?.storedFile.deleteMany({ where: { ownerModule: 'core' } });
    await app?.close();
    await prisma?.$disconnect();
  });

  it('est réservé à l’administrateur', async () => {
    await agent.agent.get('/api/admin/settings').expect(403);
    await patch(agent, { ministryName: 'Pirate' }).expect(403);
    await logo(agent, png, 'logo.png').expect(403);
    await request(app.getHttpServer()).get('/api/admin/settings').expect(401);
    await request(app.getHttpServer()).patch('/api/admin/settings').send({}).expect(401);
  });

  it('montre les paramètres et les types de fichiers possibles, sans jamais proposer un logiciel', async () => {
    const body = (await admin.agent.get('/api/admin/settings').expect(200)).body;
    expect(body).toMatchObject({
      ministryName: expect.any(String),
      sessionIdleMinutes: expect.any(Number),
      maxFileSizeMb: expect.any(Number),
      maxFileSizeCeilingMb: 200,
    });
    const offered = body.availableExtensions.map((e: { extension: string }) => e.extension);
    expect(offered).toEqual(expect.arrayContaining(['pdf', 'docx', 'png']));
    for (const forbidden of ['exe', 'msi', '7z', 'iso']) expect(offered).not.toContain(forbidden);
  });

  it('refuse les valeurs invalides côté serveur', async () => {
    for (const bad of [
      { sessionIdleMinutes: 1 },
      { sessionIdleMinutes: 9999 },
      { sessionIdleMinutes: 30.5 },
      { maxFileSizeMb: 0 },
      { maxFileSizeMb: 500 },
      { ministryName: 'ab' },
      { allowedExtensions: [] },
      { allowedExtensions: ['pdf', 'exe'] },
      { allowedExtensions: ['pdf', 'inconnu'] },
      { inconnu: 1 },
      {},
    ]) {
      await patch(admin, bad).expect(400);
    }
  });

  it('applique tout de suite les changements, les inscrit au journal avec l’ancienne et la nouvelle valeur', async () => {
    const name = `Ministère d’essai ${Date.now()}`;
    const exts = (initial.allowedExtensions as string[]).filter((e) => e !== 'odp');
    const res = await patch(admin, {
      ministryName: name,
      maxFileSizeMb: 99,
      allowedExtensions: exts,
    }).expect(200);
    expect(res.body).toMatchObject({ ministryName: name, maxFileSizeMb: 99 });

    // Effet sans redémarrage : le noyau des fichiers et l'identité publique lisent la nouvelle valeur.
    const limits = (await admin.agent.get('/api/admin/files/limits').expect(200)).body;
    expect(limits.maxMb).toBe(99);
    expect(limits.extensions).not.toContain('odp');
    expect((await branding()).name).toBe(name);

    const entry = await prisma.auditLog.findFirst({
      where: { action: 'settings.updated' },
      orderBy: { occurredAt: 'desc' },
    });
    expect(JSON.stringify(entry?.details)).toContain('ministry.name');
    expect(JSON.stringify(entry?.details)).toContain(name);

    // Rien n'a changé : pas d'entrée de journal inutile.
    const before = await prisma.auditLog.count({ where: { action: 'settings.updated' } });
    await patch(admin, { maxFileSizeMb: 99 }).expect(200);
    expect(await prisma.auditLog.count({ where: { action: 'settings.updated' } })).toBe(before);
  });

  it('l’identité publique est lisible sans connexion et ne contient aucune donnée d’agent', async () => {
    const view = await branding();
    expect(Object.keys(view).sort()).toEqual(['logoUrl', 'name']);
  });

  it('logo : PNG ou JPEG seulement, jamais servi avant l’analyse, remplaçable et supprimable', async () => {
    await logo(admin, pdf, 'logo.pdf').expect(415);
    await logo(admin, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'logo.svg').expect(
      415,
    );
    await logo(admin, Buffer.from('pas une image'), 'logo.png').expect(415);

    const first = await logo(admin, png, 'logo.png').expect(201);
    expect(first.body).toMatchObject({ name: 'logo.png', scanStatus: 'pending' });
    // En attente d'analyse : le logo par défaut reste affiché.
    expect((await branding()).logoUrl).toBeNull();
    await request(app.getHttpServer()).get('/api/branding/logo').expect(404);
    expect((await admin.agent.get('/api/admin/settings').expect(200)).body.logo.scanStatus).toBe(
      'pending',
    );

    await scanAll();
    const view = await branding();
    expect(view.logoUrl).toMatch(/^\/api\/branding\/logo\?v=[0-9a-f-]{36}$/);
    const served = await request(app.getHttpServer()).get('/api/branding/logo').expect(200);
    expect(served.headers['content-type']).toContain('image/png');
    expect(served.headers['x-content-type-options']).toBe('nosniff');

    // Remplacement : l'ancien fichier est supprimé du noyau.
    const oldId = (await prisma.setting.findUniqueOrThrow({ where: { key: LOGO_SETTING } }))
      .value as string;
    await logo(admin, png, 'nouveau.png').expect(201);
    expect(await prisma.storedFile.findUnique({ where: { id: oldId } })).toBeNull();

    await admin.agent
      .delete('/api/admin/settings/logo')
      .set('x-csrf-token', admin.csrf)
      .expect(204);
    expect((await branding()).logoUrl).toBeNull();
    const logs = (
      await prisma.auditLog.findMany({ where: { action: { startsWith: 'settings.logo' } } })
    ).map((l) => l.action);
    expect(logs).toEqual(
      expect.arrayContaining(['settings.logo_changed', 'settings.logo_removed']),
    );
  });

  it('un logo infecté est mis en quarantaine : il n’est jamais servi', async () => {
    await logo(admin, Buffer.concat([png, Buffer.from(EICAR)]), 'piege.png').expect(201);
    await scanAll();
    expect((await branding()).logoUrl).toBeNull();
    await request(app.getHttpServer()).get('/api/branding/logo').expect(404);
    expect((await admin.agent.get('/api/admin/settings').expect(200)).body.logo.scanStatus).toBe(
      'infected',
    );
    await admin.agent
      .delete('/api/admin/settings/logo')
      .set('x-csrf-token', admin.csrf)
      .expect(204);
  });
});
