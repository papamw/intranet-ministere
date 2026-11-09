import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import {
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  type INestApplication,
  type OnModuleInit,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Response as SupertestResponse } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';
import type { AuthedRequest } from '../auth/auth.types.js';
import { DEFAULT_SETTINGS } from '../database/core-data.js';
import { createPrismaClient, type PrismaClient } from '../database/prisma-client.js';
import { seedCore } from '../database/seed-core.js';
import { JobQueue } from '../jobs/job-queue.service.js';
import { discoverModules } from '../modules/discovery.js';
import { FilesService, SCAN_JOB, type StoredFileView } from './files.service.js';
import { ClamdScanner, VirusScanner, type ScanVerdict } from './virus-scanner.js';

const FIXTURES = join(import.meta.dirname, '../../../test/fixtures');
const fixture = (name: string) => readFileSync(join(FIXTURES, name));
/** Chaîne de test EICAR, reconstituée à l'exécution pour ne pas déclencher l'antivirus du poste sur le dépôt. */
const EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join(
  '',
);

/** Analyseur simulé : détecte EICAR, et peut être « arrêté » pour simuler ClamAV indisponible. */
class FakeScanner extends VirusScanner {
  down = false;
  async scan(data: Readable): Promise<ScanVerdict> {
    const chunks: Buffer[] = [];
    for await (const c of data) chunks.push(Buffer.from(c as Buffer));
    if (this.down) throw new Error('ClamAV injoignable : connect ECONNREFUSED');
    return Buffer.concat(chunks).includes('EICAR-STANDARD-ANTIVIRUS-TEST-FILE')
      ? { infected: true, signature: 'Eicar-Test-Signature' }
      : { infected: false };
  }
  async ping() {
    return !this.down;
  }
}

const events = { scanned: [] as StoredFileView[], purged: [] as string[] };

/** Module propriétaire fictif : il reçoit et sert des fichiers sans règle d'accès propre. */
@Controller('test/files')
class ProbeFilesController implements OnModuleInit {
  constructor(@Inject(FilesService) private readonly files: FilesService) {}
  onModuleInit() {
    this.files.registerOwner('zz-files', {
      scanned: async (f) => void events.scanned.push(f),
      purged: async (ids) => void events.purged.push(...ids),
    });
  }
  @Post()
  upload(@Req() req: AuthedRequest) {
    return this.files.receive(req as Request, {
      ownerModule: 'zz-files',
      uploadedById: req.auth!.user.id,
    });
  }
  @Get(':id')
  async download(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    await this.files.send(res, id);
  }
}

const binary = (res: SupertestResponse, cb: (e: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

describe.skipIf(!TEST_DATABASE_URL)('fichiers du noyau (AD-08, ES-05, EF-32, EF-34)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let jobs: JobQueue;
  let files: FilesService;
  const scanner = new FakeScanner();
  let session: Awaited<ReturnType<typeof loginAs>>;
  let admin: Awaited<ReturnType<typeof loginAs>>;
  let agentSession: Awaited<ReturnType<typeof loginAs>>;
  const root = () => process.env.FILES_DIR!;

  const upload = (buf: Buffer | string, filename: string, s = session) =>
    s.agent
      .post('/api/test/files')
      .set('x-csrf-token', s.csrf)
      .attach('file', Buffer.from(buf), filename);
  const runScans = async () => {
    await prisma.job.updateMany({
      where: { type: SCAN_JOB, status: 'pending' },
      data: { runAt: new Date() },
    });
    return jobs.drain();
  };
  const listDir = async (area: string) =>
    (await readdir(join(root(), area), { recursive: true, withFileTypes: true }).catch(() => []))
      .filter((d) => d.isFile())
      .map((d) => d.name);

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    // Modules réels : les routes `/api/admin/…` relèvent du module Administration, qui doit être installé.
    app = await bootApp(await discoverModules(), {
      controllers: [ProbeFilesController],
      overrides: [{ provide: VirusScanner, useValue: scanner }],
    });
    jobs = app.get(JobQueue);
    files = app.get(FilesService);
    await prisma.job.deleteMany({ where: { type: SCAN_JOB } });
    session = await loginAs(app, await createUser(prisma, ['contributor']));
    admin = await loginAs(app, await createUser(prisma, ['admin']));
    agentSession = await loginAs(app, await createUser(prisma, ['agent']));
  });
  beforeEach(() => {
    scanner.down = false;
    events.scanned.length = 0;
    events.purged.length = 0;
  });
  afterAll(async () => {
    await prisma.storedFile.deleteMany({ where: { ownerModule: 'zz-files' } });
    await prisma.job.deleteMany({ where: { type: SCAN_JOB } });
    await app.close();
    await prisma.$disconnect();
  });

  describe('dépôt', () => {
    it('stocke sous un nom aléatoire, calcule le SHA-256 et ne sert rien avant l’analyse', async () => {
      const pdf = fixture('sample.pdf');
      const res = await upload(pdf, 'Rapport annuel 2026.pdf').expect(201);
      const file = res.body.file as StoredFileView;
      expect(file).toMatchObject({
        name: 'Rapport annuel 2026.pdf',
        extension: 'pdf',
        mimeType: 'application/pdf',
        size: pdf.length,
        scanStatus: 'pending',
        sha256: createHash('sha256').update(pdf).digest('hex'),
      });
      expect(res.body.file).not.toHaveProperty('storageKey');

      const row = await prisma.storedFile.findUniqueOrThrow({ where: { id: file.id } });
      expect(row.storageKey).toMatch(/^[a-f0-9]{40}$/);
      expect(row.storageKey).not.toContain('Rapport');
      expect(await listDir('tmp')).toContain(row.storageKey);
      expect(await listDir('objects')).not.toContain(row.storageKey);

      await session.agent.get(`/api/test/files/${file.id}`).expect(404);
    });

    it('sert un fichier sain en pièce jointe, avec nosniff et le type fixé par le serveur', async () => {
      const pdf = fixture('sample.pdf');
      const { body } = await upload(pdf, 'Note n°12 "finale".pdf').expect(201);
      await runScans();
      expect(events.scanned.map((f) => f.id)).toContain(body.file.id);
      const res = await session.agent
        .get(`/api/test/files/${body.file.id}`)
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-disposition']).toMatch(
        /^attachment; filename="Note n_12 finale.pdf"; filename\*=UTF-8''Note%20n%C2%B012%20finale.pdf$/,
      );
      expect(res.headers['content-security-policy']).toContain('sandbox');
      expect(Buffer.compare(res.body as Buffer, pdf)).toBe(0);
    });

    it.each([
      ['sample.docx', 'Lettre.docx'],
      ['sample.xlsx', 'Budget.xlsx'],
      ['sample.png', 'Logo.png'],
      ['sample.zip', 'Archive.zip'],
    ])('accepte %s', async (fx, name) => {
      await upload(fixture(fx), name).expect(201);
    });

    it('accepte un texte ou un CSV (sans signature binaire)', async () => {
      await upload('nom;prénom\nDIOP;Awa\n', 'agents.csv').expect(201);
      await upload('Compte rendu de réunion', 'compte-rendu.txt').expect(201);
    });

    it('refuse une extension hors de la liste blanche, sans rien stocker', async () => {
      const before = await prisma.storedFile.count();
      const res = await upload(Buffer.from([0x4d, 0x5a, 0x90, 0x00]), 'outil.exe').expect(415);
      expect(res.body.message).toMatch(/non autorisé/);
      await upload('x', 'sans-extension').expect(415);
      expect(await prisma.storedFile.count()).toBe(before);
    });

    it('refuse un fichier dont le contenu ne correspond pas à l’extension (type réel)', async () => {
      const before = await prisma.storedFile.count();
      const exe = Buffer.concat([Buffer.from([0x4d, 0x5a, 0x90, 0x00]), Buffer.alloc(200)]);
      const r1 = await upload(exe, 'facture.pdf').expect(415);
      expect(r1.body.message).toMatch(/ne correspond pas/);
      await upload('pas une image', 'photo.png').expect(415);
      await upload(fixture('sample.pdf'), 'tableau.xlsx').expect(415);
      await upload(Buffer.from([0x00, 0x01, 0x02, 0x00]), 'donnees.csv').expect(415);
      await upload(fixture('sample.docx'), 'archive.zip').expect(415);
      expect(await prisma.storedFile.count()).toBe(before);
      expect(await listDir('tmp')).toHaveLength(
        await prisma.storedFile.count({ where: { scanStatus: 'pending' } }),
      );
    });

    it('refuse une extension permise par l’administrateur mais que le serveur ne sait pas vérifier', async () => {
      await prisma.setting.update({
        where: { key: 'files.allowed_extensions' },
        data: { value: [...(DEFAULT_SETTINGS['files.allowed_extensions'] as string[]), 'doc'] },
      });
      try {
        await upload('x', 'ancien.doc').expect(415);
      } finally {
        await prisma.setting.update({
          where: { key: 'files.allowed_extensions' },
          data: { value: DEFAULT_SETTINGS['files.allowed_extensions'] as string[] },
        });
      }
    });

    it('applique la taille maximale réglable (413) et ne garde rien du fichier tronqué', async () => {
      await prisma.setting.update({ where: { key: 'files.max_size_mb' }, data: { value: 1 } });
      try {
        const before = await listDir('tmp');
        const big = Buffer.alloc(1024 * 1024 + 10, 0x41);
        const res = await upload(big, 'gros.txt').expect(413);
        expect(res.body.message).toMatch(/maximum 1 Mo/);
        expect(await listDir('tmp')).toEqual(before);
      } finally {
        await prisma.setting.update({ where: { key: 'files.max_size_mb' }, data: { value: 100 } });
      }
    });

    it('refuse un envoi qui n’est pas multipart, ou sans fichier', async () => {
      await session.agent
        .post('/api/test/files')
        .set('x-csrf-token', session.csrf)
        .send({ a: 1 })
        .expect(400);
      await session.agent
        .post('/api/test/files')
        .set('x-csrf-token', session.csrf)
        .field('note', 'rien')
        .expect(400);
    });
  });

  describe('analyse antivirus (EF-34)', () => {
    it('met un fichier infecté en quarantaine : jamais servi, tracé, propriétaire prévenu', async () => {
      const { body } = await upload(EICAR, 'facture.txt').expect(201);
      await runScans();
      const row = await prisma.storedFile.findUniqueOrThrow({ where: { id: body.file.id } });
      expect(row.scanStatus).toBe('infected');
      expect(row.scanResult).toBe('Eicar-Test-Signature');
      expect(row.quarantinedAt).not.toBeNull();
      expect(await listDir('quarantine')).toContain(row.storageKey);
      expect(await listDir('objects')).not.toContain(row.storageKey);
      expect(await listDir('tmp')).not.toContain(row.storageKey);

      await session.agent.get(`/api/test/files/${row.id}`).expect(404);
      await admin.agent.get(`/api/test/files/${row.id}`).expect(404);

      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'core.files.quarantined', objectId: row.id },
      });
      expect(audit.details).toMatchObject({
        signature: 'Eicar-Test-Signature',
        name: 'facture.txt',
      });
      expect(events.scanned.find((f) => f.id === row.id)?.scanStatus).toBe('infected');
    });

    it('ClamAV arrêté : le fichier reste en attente et non servi, puis passe en erreur ; l’administrateur relance', async () => {
      const { body } = await upload('Ordre du jour', 'odj.txt').expect(201);
      scanner.down = true;
      for (let i = 0; i < 5; i++) await runScans();
      let row = await prisma.storedFile.findUniqueOrThrow({ where: { id: body.file.id } });
      expect(row.scanStatus).toBe('error');
      expect(row.scanResult).toMatch(/injoignable/);
      await session.agent.get(`/api/test/files/${row.id}`).expect(404);

      const listed = await admin.agent.get('/api/admin/files?status=error').expect(200);
      expect(listed.body.items.map((f: StoredFileView) => f.id)).toContain(row.id);

      scanner.down = false;
      await admin.agent
        .post(`/api/admin/files/${row.id}/rescan`)
        .set('x-csrf-token', admin.csrf)
        .expect(201);
      await runScans();
      row = await prisma.storedFile.findUniqueOrThrow({ where: { id: body.file.id } });
      expect(row.scanStatus).toBe('clean');
      await session.agent.get(`/api/test/files/${row.id}`).expect(200);
    });

    it('purge la quarantaine après le délai réglé, et prévient le propriétaire', async () => {
      const { body } = await upload(EICAR, 'vieux.txt').expect(201);
      await runScans();
      const row = await prisma.storedFile.update({
        where: { id: body.file.id },
        data: { quarantinedAt: new Date(Date.now() - 31 * 24 * 60 * 60_000) },
      });
      const recent = await upload(EICAR, 'recent.txt').expect(201);
      await runScans();

      expect(await files.purgeQuarantine()).toBeGreaterThanOrEqual(1);
      expect(await prisma.storedFile.findUnique({ where: { id: row.id } })).toBeNull();
      expect(await listDir('quarantine')).not.toContain(row.storageKey);
      expect(events.purged).toContain(row.id);
      expect(
        await prisma.storedFile.findUnique({ where: { id: recent.body.file.id } }),
      ).not.toBeNull();
      expect(
        await prisma.auditLog.count({
          where: { action: 'core.files.quarantine_purged', objectId: row.id },
        }),
      ).toBe(1);
    });
  });

  describe('administration', () => {
    it('réserve le suivi de la quarantaine à l’administrateur', async () => {
      await agentSession.agent.get('/api/admin/files').expect(403);
      await session.agent.get('/api/admin/files').expect(403);
      const res = await admin.agent.get('/api/admin/files?status=infected').expect(200);
      expect(res.body.items.every((f: StoredFileView) => f.scanStatus === 'infected')).toBe(true);
    });

    it('supprime définitivement un fichier en quarantaine, mais pas un fichier sain', async () => {
      const bad = await upload(EICAR, 'a-supprimer.txt').expect(201);
      const good = await upload('ok', 'sain.txt').expect(201);
      await runScans();
      await admin.agent
        .delete(`/api/admin/files/${good.body.file.id}`)
        .set('x-csrf-token', admin.csrf)
        .expect(404);
      await admin.agent
        .delete(`/api/admin/files/${bad.body.file.id}`)
        .set('x-csrf-token', admin.csrf)
        .expect(204);
      expect(await prisma.storedFile.findUnique({ where: { id: bad.body.file.id } })).toBeNull();
    });
  });
});

/** Avec le vrai démon ClamAV (intégration continue, parcours réel) : `CLAMD_TEST_HOST=127.0.0.1 CLAMD_TEST_PORT=…`. */
describe.skipIf(!process.env.CLAMD_TEST_HOST)('ClamAV réel', () => {
  const scanner = new ClamdScanner(
    process.env.CLAMD_TEST_HOST!,
    Number(process.env.CLAMD_TEST_PORT ?? 3310),
    60_000,
  );
  const stream = async (buf: Buffer) => (await import('node:stream')).Readable.from([buf]);

  it('répond au ping, laisse passer un fichier sain et détecte EICAR', async () => {
    expect(await scanner.ping()).toBe(true);
    expect(await scanner.scan(await stream(fixture('sample.pdf')))).toEqual({ infected: false });
    const verdict = await scanner.scan(await stream(Buffer.from(EICAR)));
    expect(verdict.infected).toBe(true);
  });

  it('analyse un gros fichier par morceaux', async () => {
    const big = Buffer.alloc(5 * 1024 * 1024, 0x61);
    expect(await scanner.scan(await stream(big))).toEqual({ infected: false });
  });

  it('signale ClamAV injoignable par une erreur', async () => {
    const off = new ClamdScanner('127.0.0.1', 1, 2000);
    await expect(off.scan(await stream(Buffer.from('x')))).rejects.toThrow(/injoignable/);
    expect(await off.ping()).toBe(false);
  });
});
