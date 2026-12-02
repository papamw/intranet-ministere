import 'reflect-metadata';
import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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

/** Exécutable Windows minimal : « MZ », puis un en-tête « PE » à l'adresse indiquée en 0x3c. */
function fakeExe(tag: string): Buffer {
  const b = Buffer.alloc(1024);
  b.write('MZ');
  b.writeUInt32LE(0x80, 0x3c);
  b.write('PE\0\0', 0x80, 'latin1');
  b.write(tag, 0x200, 'latin1');
  return b;
}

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

describe.skipIf(!TEST_DATABASE_URL)('Outils informatiques (EF-40 à EF-45, ES-06)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let jobs: JobQueue;
  let admin: Session, agent: Session, other: Session;
  let categoryId: string;

  const session = async (roles: string[]): Promise<Session> => {
    const user = await createUser(prisma, roles);
    return { ...(await loginAs(app, user)), id: user.id };
  };
  const post = (s: Session, url: string, body: object) =>
    s.agent.post(url).set('x-csrf-token', s.csrf).send(body);
  const unique = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8)}`;
  const newTool = async (extra: Record<string, unknown> = {}) =>
    (
      await post(admin, '/api/tools', {
        name: unique('Outil'),
        abbreviation: 'OT',
        categoryId,
        description: 'Un outil de test.',
        platforms: ['Windows'],
        ...extra,
      }).expect(201)
    ).body as { id: string; name: string };
  const upload = (
    s: Session,
    id: string,
    content: Buffer | string,
    name: string,
    version = '1.0.0',
  ) =>
    s.agent
      .post(`/api/tools/${id}/versions`)
      .set('x-csrf-token', s.csrf)
      .field('version', version)
      .attach('file', Buffer.from(content), name);
  const scanAll = async () => {
    await prisma.job.updateMany({
      where: { type: SCAN_JOB, status: 'pending' },
      data: { runAt: new Date() },
    });
    await jobs.drain();
  };

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules(), {
      overrides: [{ provide: VirusScanner, useValue: new FakeScanner() }],
    });
    jobs = app.get(JobQueue);
    [admin, agent, other] = await Promise.all([
      session(['admin']),
      session(['agent']),
      session(['agent', 'contributor']),
    ]);
    categoryId = (await prisma.category.findFirstOrThrow({ where: { kind: 'tool' } })).id;
  });
  afterAll(async () => {
    await prisma?.job.deleteMany({ where: { type: SCAN_JOB, status: 'pending' } });
    await prisma?.toolsRequest.deleteMany({});
    await prisma?.toolsVersion.deleteMany({});
    await prisma?.storedFile.deleteMany({ where: { ownerModule: 'tools' } });
    await app?.close();
    await prisma?.$disconnect();
  });

  it('crée les cinq catégories de départ', async () => {
    const res = await agent.agent.get('/api/tools/categories').expect(200);
    expect(res.body.items.map((c: { name: string }) => c.name)).toEqual(
      expect.arrayContaining(['Bureautique', 'Sécurité', 'Réseau', 'Développement', 'Pilotes']),
    );
  });

  it('seul l’administrateur ajoute un outil ou un binaire (ES-06)', async () => {
    await post(agent, '/api/tools', {
      name: 'X',
      abbreviation: 'XX',
      categoryId,
      description: 'Interdit.',
      platforms: ['Windows'],
    }).expect(403);
    const tool = await newTool();
    await upload(agent, tool.id, fakeExe('a'), 'setup.exe').expect(403);
    await upload(admin, tool.id, fakeExe('a'), 'setup.exe').expect(201);
    await request(app.getHttpServer()).post('/api/tools').send({}).expect(401);
  });

  it('l’empreinte est calculée par le serveur et correspond au fichier déposé', async () => {
    const tool = await newTool();
    const exe = fakeExe('empreinte');
    const res = await upload(admin, tool.id, exe, 'setup.exe', '2.1.0').expect(201);
    expect(res.body.sha256).toBe(createHash('sha256').update(exe).digest('hex'));
    // L'empreinte ne se fournit pas à la main : un champ « sha256 » est ignoré.
    const forged = await admin.agent
      .post(`/api/tools/${tool.id}/versions`)
      .set('x-csrf-token', admin.csrf)
      .field('version', '2.2.0')
      .field('sha256', 'a'.repeat(64))
      .attach('file', fakeExe('autre'), 'setup.exe')
      .expect(201);
    expect(forged.body.sha256).not.toBe('a'.repeat(64));
  });

  it('refuse un type de fichier hors catalogue, un faux exécutable et une version invalide', async () => {
    const tool = await newTool();
    await upload(admin, tool.id, 'texte', 'notes.txt').expect(415);
    await upload(admin, tool.id, 'pas un exécutable', 'setup.exe').expect(415);
    await upload(admin, tool.id, fakeExe('v'), 'setup.exe', 'v 1;drop').expect(400);
    await upload(admin, tool.id, fakeExe('v'), 'setup.exe', '1.0.0').expect(201);
    await upload(admin, tool.id, fakeExe('w'), 'setup.exe', '1.0.0').expect(409);
  });

  it('les logiciels ne sont jamais admis dans le Partage de données', async () => {
    const space = (
      await post(admin, '/api/documents/spaces', { name: unique('Espace outils') }).expect(201)
    ).body as { id: string };
    // Même l'administrateur ne peut pas y déposer un exécutable : le contrôle est celui du noyau.
    const res = await admin.agent
      .post(`/api/documents/spaces/${space.id}/files`)
      .set('x-csrf-token', admin.csrf)
      .field('accessLevel', 'ministry')
      .attach('file', fakeExe('doc'), 'setup.exe');
    expect(res.status).toBe(415);
  });

  it('un fichier n’est servi qu’après l’analyse, à un agent connecté, avec les en-têtes sûrs ; le téléchargement est compté et tracé', async () => {
    const tool = await newTool();
    const v = (await upload(admin, tool.id, fakeExe('ok'), 'setup.exe', '3.0.0').expect(201)).body;
    // En attente : ni listé ni servi pour un agent, visible de l'administrateur.
    expect((await agent.agent.get(`/api/tools/${tool.id}`).expect(200)).body.latest).toBeNull();
    await agent.agent.get(`/api/tools/${tool.id}/download`).expect(404);
    expect(
      (await admin.agent.get(`/api/tools/${tool.id}`).expect(200)).body.latest.scanStatus,
    ).toBe('pending');
    await scanAll();
    const seen = (await agent.agent.get(`/api/tools/${tool.id}`).expect(200)).body;
    expect(seen.latest).toMatchObject({ version: '3.0.0', sha256: v.sha256 });
    expect(seen.latest.scanStatus).toBeUndefined();

    const res = await agent.agent.get(`/api/tools/${tool.id}/download`).expect(200);
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    // Les outils sont à la portée de tout le monde : un visiteur non connecté télécharge aussi, mêmes en-têtes.
    await request(app.getHttpServer()).get(`/api/tools/${tool.id}`).expect(200);
    const anonymous = await request(app.getHttpServer())
      .get(`/api/tools/${tool.id}/download`)
      .expect(200);
    expect(anonymous.headers['content-disposition']).toContain('attachment');
    expect(anonymous.headers['x-content-type-options']).toBe('nosniff');

    // Le compteur et le journal sont écrits juste après l'envoi du fichier : on attend qu'ils soient là.
    await vi.waitFor(async () => {
      const counted = await prisma.toolsUsage.aggregate({
        where: { toolId: tool.id },
        _sum: { count: true },
      });
      expect(counted._sum.count).toBe(2);
      expect(
        await prisma.auditLog.count({ where: { action: 'tools.downloaded', objectId: tool.id } }),
      ).toBe(2);
    });
    // Les deux téléchargements sont tracés ; celui du visiteur n'a pas de nom, seulement l'adresse IP.
    const audit = await prisma.auditLog.findMany({
      where: { action: 'tools.downloaded', objectId: tool.id },
    });
    expect(audit).toHaveLength(2);
    expect(audit.map((a) => a.userId).sort()).toEqual([agent.id, null].sort());
    expect(JSON.stringify(audit[0]!.details)).toContain(v.sha256);
    // L'administrateur voit le total.
    expect((await admin.agent.get(`/api/tools/${tool.id}`).expect(200)).body.downloads).toBe(2);
  });

  it('un binaire infecté est mis en quarantaine : jamais servi, l’administrateur est notifié', async () => {
    const tool = await newTool();
    const exe = Buffer.concat([fakeExe('virus'), Buffer.from(EICAR)]);
    await upload(admin, tool.id, exe, 'setup.exe', '9.9.9').expect(201);
    await scanAll();
    await agent.agent.get(`/api/tools/${tool.id}/download`).expect(404);
    expect(
      (await admin.agent.get(`/api/tools/${tool.id}`).expect(200)).body.latest.scanStatus,
    ).toBe('infected');
    await admin.agent.get(`/api/tools/${tool.id}/download`).expect(404);
    const note = await prisma.notification.findMany({
      where: { userId: admin.id, type: 'tools.quarantined' },
    });
    expect(note.length).toBeGreaterThan(0);
  });

  it('chaque version est conservée ; la dernière saine est proposée par défaut', async () => {
    const tool = await newTool();
    await upload(admin, tool.id, fakeExe('1'), 'setup.exe', '1.0.0').expect(201);
    await new Promise((r) => setTimeout(r, 15));
    await upload(admin, tool.id, fakeExe('2'), 'setup.exe', '1.1.0').expect(201);
    await scanAll();
    const detail = (await agent.agent.get(`/api/tools/${tool.id}`).expect(200)).body;
    expect(detail.latest.version).toBe('1.1.0');
    expect(detail.versions.map((v: { version: string }) => v.version)).toEqual(['1.1.0', '1.0.0']);
    await agent.agent
      .get(`/api/tools/${tool.id}/versions/${detail.versions[1].id}/download`)
      .expect(200);
    await post(admin, '/api/tools', {}).expect(400);
    await admin.agent
      .delete(`/api/tools/${tool.id}/versions/${detail.versions[0].id}`)
      .set('x-csrf-token', admin.csrf)
      .expect(204);
    expect((await agent.agent.get(`/api/tools/${tool.id}`).expect(200)).body.latest.version).toBe(
      '1.0.0',
    );
  });

  it('retirer un outil le cache aux agents mais pas à l’administrateur ; un seul pack recommandé', async () => {
    const a = await newTool({ featured: true });
    const b = await newTool({ featured: true });
    const list = async (s: Session) =>
      (await s.agent.get('/api/tools').expect(200)).body.items as {
        id: string;
        featured: boolean;
        active: boolean;
      }[];
    const featured = (await list(agent)).filter((t) => t.featured);
    expect(featured.map((t) => t.id)).toEqual([b.id]);
    await admin.agent
      .patch(`/api/tools/${b.id}`)
      .set('x-csrf-token', admin.csrf)
      .send({ active: false })
      .expect(200);
    expect((await list(agent)).some((t) => t.id === b.id)).toBe(false);
    await agent.agent.get(`/api/tools/${b.id}`).expect(404);
    await agent.agent.get(`/api/tools/${b.id}/download`).expect(404);
    const asAdmin = (await list(admin)).find((t) => t.id === b.id);
    expect(asAdmin).toMatchObject({ active: false, featured: false });
    expect((await list(agent)).some((t) => t.id === a.id)).toBe(true);
  });

  it('filtre par catégorie ; une catégorie utilisée ne se supprime pas', async () => {
    const cat = (await post(admin, '/api/tools/categories', { name: unique('Cat') }).expect(201))
      .body as { id: string };
    const tool = await newTool({ categoryId: cat.id });
    const only = (await agent.agent.get(`/api/tools?category=${cat.id}`).expect(200)).body.items;
    expect(only.map((t: { id: string }) => t.id)).toEqual([tool.id]);
    await admin.agent
      .delete(`/api/tools/categories/${cat.id}`)
      .set('x-csrf-token', admin.csrf)
      .expect(409);
    await post(agent, '/api/tools/categories', { name: 'Pirate' }).expect(403);
  });

  it('demandes de logiciel : l’agent demande, l’administrateur est notifié, répond, et le demandeur est notifié', async () => {
    const created = (
      await post(agent, '/api/tools/requests', {
        title: 'Éditeur de PDF',
        justification: 'Pour annoter les dossiers de la direction.',
      }).expect(201)
    ).body as { id: string; status: string };
    expect(created.status).toBe('received');
    // La diffusion aux administrateurs passe par la file de tâches.
    await jobs.drain();
    expect(
      await prisma.notification.count({ where: { userId: admin.id, type: 'tools.requested' } }),
    ).toBeGreaterThan(0);

    // Un agent ne voit que ses demandes ; il ne répond pas.
    const mine = (await agent.agent.get('/api/tools/requests').expect(200)).body;
    expect(mine.items.map((r: { id: string }) => r.id)).toContain(created.id);
    const others = (await other.agent.get('/api/tools/requests').expect(200)).body;
    expect(others.items.map((r: { id: string }) => r.id)).not.toContain(created.id);
    await other.agent
      .patch(`/api/tools/requests/${created.id}`)
      .set('x-csrf-token', other.csrf)
      .send({ status: 'accepted' })
      .expect(403);

    const answered = (
      await admin.agent
        .patch(`/api/tools/requests/${created.id}`)
        .set('x-csrf-token', admin.csrf)
        .send({ status: 'accepted', response: 'Ajouté au catalogue le mois prochain.' })
        .expect(200)
    ).body;
    expect(answered).toMatchObject({ status: 'accepted', requester: 'Awa DIOP' });
    const notes = await prisma.notification.findMany({
      where: { userId: agent.id, type: 'tools.request-answered' },
    });
    expect(notes).toHaveLength(1);
    expect(notes[0]!.content).toContain('acceptée');
    await post(agent, '/api/tools/requests', { title: 'ab', justification: 'court' }).expect(400);
  });

  it('actions sensibles tracées au journal d’audit', async () => {
    const tool = await newTool();
    await upload(admin, tool.id, fakeExe('audit'), 'setup.exe', '5.0.0').expect(201);
    const actions = (await prisma.auditLog.findMany({ where: { objectId: tool.id } })).map(
      (a) => a.action,
    );
    expect(actions).toEqual(expect.arrayContaining(['tools.created', 'tools.version_added']));
  });
});
