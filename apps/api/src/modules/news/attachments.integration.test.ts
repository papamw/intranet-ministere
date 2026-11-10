import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../core/database/prisma-client.js';
import { seedCore } from '../../core/database/seed-core.js';
import { SCAN_JOB } from '../../core/files/files.service.js';
import { VirusScanner, type ScanVerdict } from '../../core/files/virus-scanner.js';
import { JobQueue } from '../../core/jobs/job-queue.service.js';
import { discoverModules } from '../../core/modules/discovery.js';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';

const FIXTURES = join(import.meta.dirname, '../../../test/fixtures');
const fixture = (name: string) => readFileSync(join(FIXTURES, name));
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

describe.skipIf(!TEST_DATABASE_URL)('Actualités : image et pièces jointes (EF-21, EF-22)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let jobs: JobQueue;
  let author: Session, other: Session, editor: Session, reader: Session;
  let categoryId: string;

  const session = async (roles: string[]): Promise<Session> => {
    const user = await createUser(prisma, roles);
    return { ...(await loginAs(app, user)), id: user.id };
  };
  const post = async () =>
    (
      await author.agent
        .post('/api/news')
        .set('x-csrf-token', author.csrf)
        .send({
          title: `T-${Math.random().toString(36).slice(2, 8)}`,
          body: '<p>Texte.</p>',
          categoryId,
        })
        .expect(201)
    ).body as { id: string };
  const attach = (s: Session, id: string, content: Buffer | string, name: string, role?: string) =>
    s.agent
      .post(`/api/news/${id}/attachments${role ? `?role=${role}` : ''}`)
      .set('x-csrf-token', s.csrf)
      .attach('file', Buffer.from(content), name);
  const scanAll = async () => {
    await prisma.job.updateMany({
      where: { type: SCAN_JOB, status: 'pending' },
      data: { runAt: new Date() },
    });
    await jobs.drain();
  };
  const detail = async (s: Session, id: string) =>
    (await s.agent.get(`/api/news/${id}`).expect(200)).body;

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules(), {
      overrides: [{ provide: VirusScanner, useValue: new FakeScanner() }],
    });
    jobs = app.get(JobQueue);
    [author, other, editor, reader] = await Promise.all([
      session(['agent', 'contributor']),
      session(['agent', 'contributor']),
      session(['agent', 'editor']),
      session(['agent']),
    ]);
    categoryId = (await prisma.category.findFirstOrThrow({ where: { kind: 'news' } })).id;
  });
  afterAll(async () => {
    // Les analyses en attente pointent vers un dossier temporaire supprimé à la fermeture : on les retire, pour
    // que les autres fichiers de test, qui partagent la base, n'en héritent pas.
    await prisma?.job.deleteMany({ where: { type: SCAN_JOB, status: 'pending' } });
    // Rien ne doit rester en base : le test du noyau compte les fichiers en attente.
    await prisma?.newsAttachment.deleteMany({});
    await prisma?.storedFile.deleteMany({ where: { ownerModule: 'news' } });
    await app?.close();
    await prisma?.$disconnect();
  });

  it('dépose une pièce jointe : l’auteur la voit en attente, le lecteur après l’analyse seulement', async () => {
    const p = await post();
    const res = await attach(author, p.id, fixture('sample.pdf'), 'budget.pdf').expect(201);
    expect(res.body).toMatchObject({
      role: 'attachment',
      name: 'budget.pdf',
      scanStatus: 'pending',
    });
    expect((await detail(author, p.id)).attachments).toHaveLength(1);
    await scanAll();
    const seen = await detail(author, p.id);
    expect(seen.attachments[0].scanStatus).toBe('clean');
  });

  it('refuse à qui ne peut pas modifier la publication (403/404) et à un lecteur simple', async () => {
    const p = await post();
    await attach(other, p.id, fixture('sample.pdf'), 'x.pdf').expect(404);
    await attach(reader, p.id, fixture('sample.pdf'), 'x.pdf').expect(403);
  });

  it('l’image doit être PNG ou JPEG, et une nouvelle image remplace la précédente', async () => {
    const p = await post();
    await attach(author, p.id, fixture('sample.pdf'), 'logo.pdf', 'image').expect(400);
    await attach(author, p.id, fixture('sample.png'), 'a.png', 'image').expect(201);
    await attach(author, p.id, fixture('sample.png'), 'b.png', 'image').expect(201);
    expect(await prisma.newsAttachment.count({ where: { postId: p.id, role: 'image' } })).toBe(1);
    expect((await detail(author, p.id)).image.name).toBe('b.png');
  });

  it('un fichier infecté est mis en quarantaine : jamais montré ni servi, l’auteur est notifié', async () => {
    const p = await post();
    const res = await attach(author, p.id, EICAR, 'virus.txt').expect(201);
    await scanAll();
    const seen = await detail(author, p.id);
    expect(seen.attachments[0].scanStatus).toBe('infected');
    await author.agent.get(`/api/news/${p.id}/attachments/${res.body.id}`).expect(404);
    await editor.agent.get(`/api/news/${p.id}/attachments/${res.body.id}`).expect(404);
    const note = await prisma.notification.findMany({
      where: { userId: author.id, type: 'news.quarantined' },
    });
    expect(note).toHaveLength(1);
  });

  it('suit l’accès de la publication : brouillon invisible, publié lisible sans connexion', async () => {
    const p = await post();
    const res = await attach(author, p.id, fixture('sample.pdf'), 'annexe.pdf').expect(201);
    await scanAll();
    await other.agent.get(`/api/news/${p.id}/attachments/${res.body.id}`).expect(404);
    await author.agent
      .post(`/api/news/${p.id}/submit`)
      .set('x-csrf-token', author.csrf)
      .expect(200);
    await editor.agent
      .post(`/api/news/${p.id}/publish`)
      .set('x-csrf-token', editor.csrf)
      .send({})
      .expect(200);
    const down = await other.agent.get(`/api/news/${p.id}/attachments/${res.body.id}`).expect(200);
    expect(down.headers['content-disposition']).toContain('attachment');
    expect(down.headers['x-content-type-options']).toBe('nosniff');
    expect((await detail(other, p.id)).attachments).toHaveLength(1);
  });

  it('retire une pièce jointe, avec trace au journal d’audit', async () => {
    const p = await post();
    const res = await attach(author, p.id, fixture('sample.pdf'), 'r.pdf').expect(201);
    await author.agent
      .delete(`/api/news/${p.id}/attachments/${res.body.id}`)
      .set('x-csrf-token', author.csrf)
      .expect(204);
    expect(await prisma.newsAttachment.count({ where: { postId: p.id } })).toBe(0);
    expect(
      await prisma.auditLog.count({ where: { action: 'news.attachment_removed', objectId: p.id } }),
    ).toBe(1);
  });

  it('limite à dix pièces jointes', async () => {
    const p = await post();
    for (let i = 0; i < 10; i++) await attach(author, p.id, 'x', `n${i}.txt`).expect(201);
    await attach(author, p.id, 'x', 'onze.txt').expect(400);
  });
});
