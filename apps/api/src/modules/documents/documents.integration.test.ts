import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import request, { type Response as SupertestResponse } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../core/database/prisma-client.js';
import { seedCore } from '../../core/database/seed-core.js';
import { FilesService, SCAN_JOB } from '../../core/files/files.service.js';
import { VirusScanner, type ScanVerdict } from '../../core/files/virus-scanner.js';
import { JobQueue } from '../../core/jobs/job-queue.service.js';
import { discoverModules } from '../../core/modules/discovery.js';
import { FANOUT_JOB } from '../../core/notifications/notification.service.js';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';
import { DocumentsService, TRASH_DAYS } from './documents.service.js';
import { COMMON_SPACE_NAME, SpacesService } from './spaces.service.js';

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

const binary = (res: SupertestResponse, cb: (e: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

type Session = Awaited<ReturnType<typeof loginAs>> & { id: string };

describe.skipIf(!TEST_DATABASE_URL)('Partage de données (EF-30 à EF-37, ES-03, ES-05)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let jobs: JobQueue;
  let documents: DocumentsService;
  let dr: { id: string; name: string }; // Direction des routes
  let dt: { id: string; name: string }; // Direction des transports
  let space: { dr: string; dt: string; common: string };
  let contribDR: Session, contrib2DR: Session, contribDT: Session;
  let agentDR: Session, agentDT: Session, agentNone: Session, admin: Session;
  const uniq = () => Math.random().toString(36).slice(2, 8);

  async function session(roles: string[], departmentId: string | null): Promise<Session> {
    const u = await createUser(prisma, roles);
    await prisma.user.update({ where: { id: u.id }, data: { departmentId } });
    return { ...(await loginAs(app, u)), id: u.id };
  }
  const api = (s: Session) => ({
    get: (p: string) => s.agent.get(`/api${p}`),
    post: (p: string, body?: object) =>
      s.agent.post(`/api${p}`).set('x-csrf-token', s.csrf).send(body),
    patch: (p: string, body: object) =>
      s.agent.patch(`/api${p}`).set('x-csrf-token', s.csrf).send(body),
    put: (p: string, body: object) =>
      s.agent.put(`/api${p}`).set('x-csrf-token', s.csrf).send(body),
    delete: (p: string) => s.agent.delete(`/api${p}`).set('x-csrf-token', s.csrf),
  });
  function upload(
    s: Session,
    spaceId: string,
    content: Buffer | string,
    filename: string,
    fields: Record<string, string> = { accessLevel: 'department' },
  ) {
    let r = s.agent.post(`/api/documents/spaces/${spaceId}/files`).set('x-csrf-token', s.csrf);
    for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
    return r.attach('file', Buffer.from(content), filename);
  }
  const runJobs = async () => {
    await prisma.job.updateMany({
      where: { type: { in: [SCAN_JOB, FANOUT_JOB] }, status: 'pending' },
      data: { runAt: new Date() },
    });
    await jobs.drain();
  };
  const names = (body: { items: { name: string }[] }) => body.items.map((i) => i.name);
  const visibleTo = async (s: Session, spaceId: string, q = '') =>
    names(
      (await api(s).get(`/documents/spaces/${spaceId}/files?pageSize=100${q}`).expect(200)).body,
    );

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules(), {
      overrides: [{ provide: VirusScanner, useValue: new FakeScanner() }],
    });
    jobs = app.get(JobQueue);
    documents = app.get(DocumentsService);
    await prisma.job.deleteMany({ where: { type: { in: [SCAN_JOB, FANOUT_JOB] } } });
    dr = await prisma.department.findUniqueOrThrow({ where: { code: 'DR' } });
    dt = await prisma.department.findUniqueOrThrow({ where: { code: 'DT' } });
    const spaces = await prisma.documentsSpace.findMany();
    space = {
      dr: spaces.find((s) => s.departmentId === dr.id)!.id,
      dt: spaces.find((s) => s.departmentId === dt.id)!.id,
      common: spaces.find((s) => s.departmentId === null)!.id,
    };
    contribDR = await session(['contributor'], dr.id);
    contrib2DR = await session(['contributor'], dr.id);
    contribDT = await session(['contributor'], dt.id);
    agentDR = await session(['agent'], dr.id);
    agentDT = await session(['agent'], dt.id);
    agentNone = await session(['agent'], null);
    admin = await session(['admin'], null);
  });
  beforeEach(async () => {
    await prisma.documentsSpaceContributor.deleteMany({ where: { spaceId: space.common } });
  });
  afterAll(async () => {
    await prisma.documentsFileAccess.deleteMany({});
    await prisma.documentsFileVersion.deleteMany({});
    await prisma.documentsFile.deleteMany({});
    await prisma.documentsFolder.updateMany({ data: { parentId: null } });
    await prisma.documentsFolder.deleteMany({});
    await prisma.storedFile.deleteMany({ where: { ownerModule: 'documents' } });
    await prisma.job.deleteMany({ where: { type: { in: [SCAN_JOB, FANOUT_JOB] } } });
    await app.close();
    await prisma.$disconnect();
  });

  describe('espaces (EF-30)', () => {
    it('crée à la première installation un espace par direction et un espace commun, une seule fois', async () => {
      const spaces = await prisma.documentsSpace.findMany();
      const departments = await prisma.department.count();
      expect(spaces.filter((s) => s.departmentId !== null)).toHaveLength(departments);
      expect(spaces.find((s) => s.departmentId === null)?.name).toBe(COMMON_SPACE_NAME);
      expect(await app.get(SpacesService).ensureInitialSpaces()).toBe(0);
    });

    it('liste les espaces avec ce que l’utilisateur peut y faire', async () => {
      const { body } = await api(contribDR).get('/documents/spaces').expect(200);
      const mine = body.items.find((s: { id: string }) => s.id === space.dr);
      expect(mine).toMatchObject({ mine: true, canContribute: true });
      expect(body.items.find((s: { id: string }) => s.id === space.dt).canContribute).toBe(false);
      const common = body.items.find((s: { id: string }) => s.id === space.common);
      expect(common).toMatchObject({
        common: true,
        canContribute: false,
        accessLevels: ['ministry', 'restricted'],
      });
    });

    it('réserve la gestion des espaces à l’administrateur', async () => {
      await api(contribDR).post('/documents/spaces', { name: 'Pirate' }).expect(403);
      const { body } = await api(admin)
        .post('/documents/spaces', { name: `Projet ${uniq()}` })
        .expect(201);
      await api(admin).patch(`/documents/spaces/${body.id}`, { active: false }).expect(200);
      const list = await api(agentDR).get('/documents/spaces').expect(200);
      expect(list.body.items.map((s: { id: string }) => s.id)).not.toContain(body.id);
      await api(agentDR).get(`/documents/spaces/${body.id}/files`).expect(404);
    });
  });

  describe('dépôt (EF-32) et droits de dépôt (section 2)', () => {
    it('le contributeur dépose dans l’espace de sa direction ; le fichier attend l’analyse', async () => {
      const name = `Rapport ${uniq()}.pdf`;
      const res = await upload(contribDR, space.dr, fixture('sample.pdf'), name).expect(201);
      expect(res.body).toMatchObject({
        name,
        accessLevel: 'department',
        available: false,
        status: 'pending',
      });
      expect(await visibleTo(agentDR, space.dr)).not.toContain(name); // pas avant l'analyse (EF-34)
      expect(await visibleTo(contribDR, space.dr)).toContain(name); // le déposant le voit, en attente
      await runJobs();
      expect(await visibleTo(agentDR, space.dr)).toContain(name);
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'documents.uploaded', objectId: res.body.id },
      });
      expect(audit.details).toMatchObject({ name, accessLevel: 'department' });
    });

    it('refuse le dépôt hors de sa direction, et à un agent, sans rien stocker', async () => {
      const before = await prisma.storedFile.count();
      await upload(contribDR, space.dt, 'x', 'intrus.txt').expect(403);
      await upload(agentDR, space.dr, 'x', 'agent.txt').expect(403);
      expect(await prisma.storedFile.count()).toBe(before);
    });

    it('exige un niveau d’accès valide, et retire le fichier stocké en cas de refus', async () => {
      const before = await prisma.storedFile.count();
      await upload(contribDR, space.dr, 'x', `a-${uniq()}.txt`, {}).expect(400);
      await upload(contribDR, space.dr, 'x', `b-${uniq()}.txt`, { accessLevel: 'secret' }).expect(
        400,
      );
      expect(await prisma.storedFile.count()).toBe(before);
    });

    it('espace commun : niveau « Direction » refusé ; contributeurs désignés par l’administrateur', async () => {
      await upload(contribDR, space.common, 'x', `c-${uniq()}.txt`, {
        accessLevel: 'ministry',
      }).expect(403);
      await api(contribDR)
        .put(`/documents/spaces/${space.common}/contributors`, { userIds: [contribDR.id] })
        .expect(403);
      await api(admin)
        .put(`/documents/spaces/${space.common}/contributors`, { userIds: [contribDR.id] })
        .expect(200);
      await upload(contribDR, space.common, 'x', `d-${uniq()}.txt`, {
        accessLevel: 'department',
      }).expect(400);
      await upload(contribDR, space.common, 'x', `e-${uniq()}.txt`, {
        accessLevel: 'ministry',
      }).expect(201);
      await api(admin)
        .put(`/documents/spaces/${space.dr}/contributors`, { userIds: [] })
        .expect(400);
    });

    it('contrôle le type réel aussi dans le module (ES-05)', async () => {
      await upload(contribDR, space.dr, Buffer.from([0x4d, 0x5a, 0, 0]), 'faux.pdf').expect(415);
      await upload(contribDR, space.dr, 'x', 'outil.exe').expect(415);
    });
  });

  describe('lecture selon le niveau d’accès (EF-33, ES-03)', () => {
    let deptFile: string, ministryFile: string, restrictedFile: string;
    const deptName = `Budget DR ${uniq()}.xlsx`;
    const ministryName = `Circulaire ${uniq()}.pdf`;
    const restrictedName = `Confidentiel ${uniq()}.docx`;

    beforeAll(async () => {
      deptFile = (await upload(contribDR, space.dr, fixture('sample.xlsx'), deptName).expect(201))
        .body.id;
      ministryFile = (
        await upload(contribDR, space.dr, fixture('sample.pdf'), ministryName, {
          accessLevel: 'ministry',
        }).expect(201)
      ).body.id;
      restrictedFile = (
        await upload(contribDR, space.dr, fixture('sample.docx'), restrictedName, {
          accessLevel: 'restricted',
          restrictedUsers: agentDT.id,
        }).expect(201)
      ).body.id;
      await runJobs();
    });

    it('« Direction » : la direction de l’espace seulement', async () => {
      expect(await visibleTo(agentDR, space.dr)).toContain(deptName);
      expect(await visibleTo(agentDT, space.dr)).not.toContain(deptName);
      expect(await visibleTo(agentNone, space.dr)).not.toContain(deptName);
      expect(await visibleTo(admin, space.dr)).toContain(deptName);
    });

    it('un agent n’ouvre pas un fichier d’une autre direction en devinant son adresse (404, rien au journal)', async () => {
      await api(agentDT).get(`/documents/files/${deptFile}`).expect(404);
      await api(agentDT).get(`/documents/files/${deptFile}/download`).expect(404);
      const versions = await prisma.documentsFileVersion.findMany({ where: { fileId: deptFile } });
      await api(agentDT)
        .get(`/documents/files/${deptFile}/versions/${versions[0]!.id}/download`)
        .expect(404);
      await api(agentDT).patch(`/documents/files/${deptFile}`, { name: 'x.xlsx' }).expect(404);
      await api(agentDT).delete(`/documents/files/${deptFile}`).expect(404);
      expect(
        await prisma.auditLog.count({
          where: { action: 'documents.downloaded', userId: agentDT.id, objectId: deptFile },
        }),
      ).toBe(0);
      // Le noyau ne sert pas non plus le fichier stocké : il n'y a pas de route de téléchargement directe.
      await api(agentDT).get(`/api/files/${versions[0]!.storedFileId}`).expect(404);
    });

    it('« Ministère » : tout agent lit et télécharge, en pièce jointe, et c’est tracé', async () => {
      expect(await visibleTo(agentDT, space.dr)).toContain(ministryName);
      const res = await api(agentDT)
        .get(`/documents/files/${ministryFile}/download`)
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(res.headers['content-disposition']).toMatch(/^attachment;/);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(Buffer.compare(res.body as Buffer, fixture('sample.pdf'))).toBe(0);
      expect(
        await prisma.auditLog.count({
          where: { action: 'documents.downloaded', userId: agentDT.id, objectId: ministryFile },
        }),
      ).toBe(1);
    });

    it('« Restreint » : les agents nommés seulement, même hors de la direction', async () => {
      expect(await visibleTo(agentDT, space.dr)).toContain(restrictedName);
      expect(await visibleTo(agentDR, space.dr)).not.toContain(restrictedName);
      await api(agentDR).get(`/documents/files/${restrictedFile}`).expect(404);
      await api(agentDT).get(`/documents/files/${restrictedFile}/download`).expect(200);
      const detail = await api(agentDT).get(`/documents/files/${restrictedFile}`).expect(200);
      expect(detail.body.restricted).toBeUndefined(); // la liste nommée n'est montrée qu'à qui peut la changer
    });

    it('« Restreint » par direction : tous les agents de la direction nommée', async () => {
      const name = `Note DT ${uniq()}.pdf`;
      const { body } = await upload(contribDR, space.dr, fixture('sample.pdf'), name, {
        accessLevel: 'restricted',
        restrictedDepartments: dt.id,
      }).expect(201);
      await runJobs();
      await api(agentDT).get(`/documents/files/${body.id}`).expect(200);
      await api(contribDT).get(`/documents/files/${body.id}`).expect(200);
      await api(agentDR).get(`/documents/files/${body.id}`).expect(404);
    });

    it('le nombre total et la pagination ne comptent jamais un fichier interdit', async () => {
      const total = async (s: Session) =>
        (await api(s).get(`/documents/spaces/${space.dr}/files?pageSize=1`).expect(200)).body
          .total as number;
      const all = await prisma.documentsFile.count({
        where: { spaceId: space.dr, folderId: null, deletedAt: null },
      });
      expect(await total(admin)).toBe(all);
      expect(await total(agentDT)).toBeLessThan(all);
    });

    it('seuls le déposant et l’administrateur changent le niveau d’accès ; c’est tracé', async () => {
      await api(contrib2DR)
        .patch(`/documents/files/${deptFile}`, { accessLevel: 'ministry' })
        .expect(403);
      await api(contribDR)
        .patch(`/documents/files/${deptFile}`, { accessLevel: 'ministry' })
        .expect(200);
      expect(await visibleTo(agentDT, space.dr)).toContain(deptName);
      await api(admin)
        .patch(`/documents/files/${deptFile}`, {
          accessLevel: 'restricted',
          restricted: { users: [agentDR.id] },
        })
        .expect(200);
      expect(await visibleTo(agentDT, space.dr)).not.toContain(deptName);
      expect(await visibleTo(agentDR, space.dr)).toContain(deptName);
      const log = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'documents.access_changed', objectId: deptFile, userId: admin.id },
      });
      expect(log.details).toMatchObject({
        before: { level: 'ministry' },
        after: { level: 'restricted', users: [agentDR.id] },
      });
      await api(admin)
        .patch(`/documents/files/${deptFile}`, { accessLevel: 'department' })
        .expect(200);
    });
  });

  describe('analyse antivirus (EF-34)', () => {
    it('un fichier infecté reste invisible ; le déposant est averti et le retrouve dans « Mes fichiers »', async () => {
      const name = `Facture ${uniq()}.txt`;
      const { body } = await upload(contribDR, space.dr, EICAR, name, {
        accessLevel: 'ministry',
      }).expect(201);
      await runJobs();
      expect(await visibleTo(agentDR, space.dr)).not.toContain(name);
      await api(agentDR).get(`/documents/files/${body.id}`).expect(404);
      await api(contribDR).get(`/documents/files/${body.id}/download`).expect(404);
      const mine = await api(contribDR).get('/documents/mine?pageSize=100').expect(200);
      expect(mine.body.items.find((i: { id: string }) => i.id === body.id)).toMatchObject({
        status: 'infected',
        available: false,
      });
      const notif = await prisma.notification.findFirst({
        where: { userId: contribDR.id, type: 'documents.quarantined' },
        orderBy: { createdAt: 'desc' },
      });
      expect(notif?.content).toContain(name);
    });

    it('la purge de la quarantaine par le noyau retire le document', async () => {
      const { body } = await upload(contribDR, space.dr, EICAR, `Virus ${uniq()}.txt`).expect(201);
      await runJobs();
      const version = await prisma.documentsFileVersion.findFirstOrThrow({
        where: { fileId: body.id },
      });
      await prisma.storedFile.update({
        where: { id: version.storedFileId },
        data: { quarantinedAt: new Date(Date.now() - 40 * 24 * 60 * 60_000) },
      });
      await app.get(FilesService).purgeQuarantine();
      expect(await prisma.documentsFile.findUnique({ where: { id: body.id } })).toBeNull();
    });
  });

  describe('notifications (EF-05)', () => {
    it('« document déposé dans mon espace » : les agents de la direction qui y ont accès, sauf le déposant', async () => {
      const name = `Planning ${uniq()}.pdf`;
      await upload(contribDR, space.dr, fixture('sample.pdf'), name).expect(201);
      await runJobs();
      await runJobs(); // diffusion par la file
      const got = async (s: Session) =>
        prisma.notification.count({
          where: { userId: s.id, type: 'documents.uploaded', content: { contains: name } },
        });
      expect(await got(agentDR)).toBe(1);
      expect(await got(contrib2DR)).toBe(1);
      expect(await got(contribDR)).toBe(0);
      expect(await got(agentDT)).toBe(0);
    });

    it('rien pour un fichier restreint à qui n’est pas nommé, ni pour l’espace commun', async () => {
      const name = `Restreint ${uniq()}.pdf`;
      await upload(contribDR, space.dr, fixture('sample.pdf'), name, {
        accessLevel: 'restricted',
        restrictedUsers: agentDR.id,
      }).expect(201);
      await api(admin)
        .put(`/documents/spaces/${space.common}/contributors`, { userIds: [contribDR.id] })
        .expect(200);
      const commonName = `Commun ${uniq()}.pdf`;
      await upload(contribDR, space.common, fixture('sample.pdf'), commonName, {
        accessLevel: 'ministry',
      }).expect(201);
      await runJobs();
      await runJobs();
      const got = (s: Session, n: string) =>
        prisma.notification.count({
          where: { userId: s.id, type: 'documents.uploaded', content: { contains: n } },
        });
      expect(await got(agentDR, name)).toBe(1);
      expect(await got(contrib2DR, name)).toBe(0);
      expect(await got(agentDR, commonName)).toBe(0);
    });
  });

  describe('versions (EF-36)', () => {
    it('un dépôt du même nom demande confirmation, puis crée une version ; l’historique reste téléchargeable', async () => {
      const name = `Procédure ${uniq()}.txt`;
      const v1 = await upload(contribDR, space.dr, 'version 1', name).expect(201);
      await runJobs();
      const check = await api(contribDR)
        .get(
          `/documents/spaces/${space.dr}/name-check?name=${encodeURIComponent(name.toUpperCase())}`,
        )
        .expect(200);
      expect(check.body).toMatchObject({ exists: true, fileId: v1.body.id, canReplace: true });

      const conflict = await upload(contribDR, space.dr, 'version 2', name).expect(409);
      expect(conflict.body.existingId).toBe(v1.body.id);
      const v2 = await upload(contrib2DR, space.dr, 'version 2', name, { replace: 'true' }).expect(
        201,
      );
      expect(v2.body).toMatchObject({ id: v1.body.id, replaced: true });

      // Tant que la version 2 n'est pas analysée, la version 1 reste servie.
      const before = await api(agentDR)
        .get(`/documents/files/${v1.body.id}/download`)
        .buffer(true)
        .parse(binary);
      expect((before.body as Buffer).toString()).toBe('version 1');
      await runJobs();
      const after = await api(agentDR)
        .get(`/documents/files/${v1.body.id}/download`)
        .buffer(true)
        .parse(binary);
      expect((after.body as Buffer).toString()).toBe('version 2');

      const detail = await api(agentDR).get(`/documents/files/${v1.body.id}`).expect(200);
      expect(detail.body.versions.map((x: { version: number }) => x.version)).toEqual([2, 1]);
      expect(detail.body.owner.id).toBe(contribDR.id); // le propriétaire reste le premier déposant
      const old = detail.body.versions[1];
      const res = await api(agentDR)
        .get(`/documents/files/${v1.body.id}/versions/${old.id}/download`)
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect((res.body as Buffer).toString()).toBe('version 1');
    });

    it('une nouvelle version infectée ne remplace pas la version saine', async () => {
      const name = `Modèle ${uniq()}.txt`;
      const v1 = await upload(contribDR, space.dr, 'sain', name).expect(201);
      await runJobs();
      await upload(contribDR, space.dr, EICAR, name, { replace: 'true' }).expect(201);
      await runJobs();
      const res = await api(agentDR)
        .get(`/documents/files/${v1.body.id}/download`)
        .buffer(true)
        .parse(binary);
      expect((res.body as Buffer).toString()).toBe('sain');
      const detail = await api(agentDR).get(`/documents/files/${v1.body.id}`).expect(200);
      expect(detail.body.versions).toHaveLength(1); // l'agent ne voit pas la version infectée
    });

    it('ne révèle pas un fichier interdit du même nom', async () => {
      const name = `Secret ${uniq()}.txt`;
      await upload(contribDR, space.dr, 'x', name, { accessLevel: 'restricted' }).expect(201);
      const check = await api(contrib2DR)
        .get(`/documents/spaces/${space.dr}/name-check?name=${encodeURIComponent(name)}`)
        .expect(200);
      expect(check.body).toEqual({ exists: true, canReplace: false });
      const res = await upload(contrib2DR, space.dr, 'y', name, { replace: 'true' }).expect(409);
      expect(res.body.existingId).toBeUndefined();
    });
  });

  describe('liste (EF-31) et « Mes fichiers » (EF-37)', () => {
    let folder: string;
    beforeAll(async () => {
      folder = (
        await api(contribDR)
          .post(`/documents/spaces/${space.dr}/folders`, { name: `Liste ${uniq()}` })
          .expect(201)
      ).body.id;
      for (const [fx, name] of [
        ['sample.xlsx', 'b-tableau.xlsx'],
        ['sample.pdf', 'a-note.pdf'],
        ['sample.docx', 'c-lettre.docx'],
      ] as const) {
        await upload(contribDR, space.dr, fixture(fx), name, {
          accessLevel: 'ministry',
          folderId: folder,
        }).expect(201);
      }
      await upload(contribDR, space.dr, 'nom;prénom\n', 'd-donnees.csv', {
        accessLevel: 'ministry',
        folderId: folder,
      }).expect(201);
      await runJobs();
    });

    it('filtre par type et trie par colonne', async () => {
      const q = (s: string) => visibleTo(agentDT, space.dr, `&folderId=${folder}${s}`);
      expect(await q('&type=spreadsheet')).toEqual(['b-tableau.xlsx']);
      expect(await q('&type=document&sort=name')).toEqual(['a-note.pdf', 'c-lettre.docx']);
      expect(await q('&type=data')).toEqual(['d-donnees.csv']);
      expect(await q('&sort=name&order=desc')).toEqual([
        'd-donnees.csv',
        'c-lettre.docx',
        'b-tableau.xlsx',
        'a-note.pdf',
      ]);
      expect(await q('&sort=type')).toEqual([
        'd-donnees.csv',
        'c-lettre.docx',
        'a-note.pdf',
        'b-tableau.xlsx',
      ]);
    });

    it('pagine par 25 par défaut et renvoie le fil d’Ariane', async () => {
      const res = await api(agentDT)
        .get(`/documents/spaces/${space.dr}/files?folderId=${folder}&pageSize=2&sort=name`)
        .expect(200);
      expect(res.body).toMatchObject({ total: 4, page: 1, pageSize: 2 });
      expect(names(res.body)).toEqual(['a-note.pdf', 'b-tableau.xlsx']);
      expect(res.body.breadcrumb.map((b: { id: string }) => b.id)).toEqual([folder]);
      const root = await api(agentDT).get(`/documents/spaces/${space.dr}/files`).expect(200);
      expect(root.body.pageSize).toBe(25);
      expect(root.body.folders.map((f: { id: string }) => f.id)).toContain(folder);
    });

    it('« Mes fichiers » : seulement ce que j’ai déposé, tous espaces confondus', async () => {
      const mine = await api(contribDR).get('/documents/mine?pageSize=100').expect(200);
      expect(
        mine.body.items.every((i: { owner: { id: string } }) => i.owner.id === contribDR.id),
      ).toBe(true);
      expect(names(mine.body)).toContain('a-note.pdf');
      expect((await api(agentDT).get('/documents/mine').expect(200)).body.total).toBe(0);
    });
  });

  describe('dossiers et corbeille (EF-35)', () => {
    it('crée, renomme, déplace un dossier, sans cycle ni doublon', async () => {
      const a = (
        await api(contribDR)
          .post(`/documents/spaces/${space.dr}/folders`, { name: `A ${uniq()}` })
          .expect(201)
      ).body;
      const b = (
        await api(contribDR)
          .post(`/documents/spaces/${space.dr}/folders`, { name: 'B', parentId: a.id })
          .expect(201)
      ).body;
      await api(contribDR)
        .post(`/documents/spaces/${space.dr}/folders`, { name: 'b', parentId: a.id })
        .expect(409);
      await api(contribDR).patch(`/documents/folders/${a.id}`, { parentId: b.id }).expect(400);
      await api(contribDR)
        .patch(`/documents/folders/${b.id}`, { name: 'B2', parentId: null })
        .expect(200);
      await api(contribDT).patch(`/documents/folders/${b.id}`, { name: 'x' }).expect(403);
      await api(agentDR).post(`/documents/spaces/${space.dr}/folders`, { name: 'x' }).expect(403);
      // Un dossier d'un autre espace n'est pas accepté.
      await upload(contribDT, space.dt, 'x', `f-${uniq()}.txt`, {
        accessLevel: 'department',
        folderId: a.id,
      }).expect(400);
    });

    it('renomme et déplace un fichier en gardant son extension', async () => {
      const f = (await upload(contribDR, space.dr, 'x', `Brouillon ${uniq()}.txt`).expect(201))
        .body;
      const dest = (
        await api(contribDR)
          .post(`/documents/spaces/${space.dr}/folders`, { name: `Dest ${uniq()}` })
          .expect(201)
      ).body;
      // Avant l'analyse, seul le déposant le voit : un autre contributeur ne peut pas encore l'organiser.
      await api(contrib2DR).patch(`/documents/files/${f.id}`, { name: 'Tôt.txt' }).expect(404);
      await runJobs();
      await api(contribDR).patch(`/documents/files/${f.id}`, { name: 'Final.pdf' }).expect(400);
      const res = await api(contrib2DR)
        .patch(`/documents/files/${f.id}`, { name: 'Final.txt', folderId: dest.id })
        .expect(200);
      expect(res.body).toMatchObject({ name: 'Final.txt', folderId: dest.id });
      await api(agentDR).patch(`/documents/files/${f.id}`, { name: 'Agent.txt' }).expect(403);
    });

    it('supprime un dossier avec son contenu, puis le restaure en entier', async () => {
      const top = (
        await api(contribDR)
          .post(`/documents/spaces/${space.dr}/folders`, { name: `Archives ${uniq()}` })
          .expect(201)
      ).body;
      const sub = (
        await api(contribDR)
          .post(`/documents/spaces/${space.dr}/folders`, { name: 'Sous', parentId: top.id })
          .expect(201)
      ).body;
      const f = (
        await upload(contribDR, space.dr, 'x', 'dedans.txt', {
          accessLevel: 'department',
          folderId: sub.id,
        }).expect(201)
      ).body;
      await runJobs();

      await api(contribDR).delete(`/documents/folders/${top.id}`).expect(204);
      await api(agentDR).get(`/documents/files/${f.id}`).expect(404);
      await api(agentDR).get(`/documents/spaces/${space.dr}/files?folderId=${sub.id}`).expect(400);
      const trash = await api(contrib2DR).get('/documents/trash').expect(200);
      expect(trash.body.folders.map((x: { id: string }) => x.id)).toContain(top.id);
      expect(trash.body.folders.map((x: { id: string }) => x.id)).not.toContain(sub.id); // part avec son parent
      expect(trash.body.retentionDays).toBe(TRASH_DAYS);
      expect((await api(agentDR).get('/documents/trash').expect(200)).body.folders).toEqual([]);

      await api(contrib2DR).post(`/documents/folders/${top.id}/restore`).expect(200);
      await api(agentDR).get(`/documents/files/${f.id}`).expect(200);
    });

    it('met un fichier à la corbeille, le restaure, et refuse un doublon à la restauration', async () => {
      const name = `Corbeille ${uniq()}.txt`;
      const f = (await upload(contribDR, space.dr, 'x', name).expect(201)).body;
      await runJobs();
      await api(agentDR).delete(`/documents/files/${f.id}`).expect(403);
      await api(contribDR).delete(`/documents/files/${f.id}`).expect(204);
      expect(await visibleTo(agentDR, space.dr)).not.toContain(name);
      await upload(contribDR, space.dr, 'autre', name).expect(201); // le nom est libre pendant le séjour en corbeille
      await api(contribDR).post(`/documents/files/${f.id}/restore`).expect(409);
      await api(agentDT).post(`/documents/files/${f.id}/restore`).expect(404);
    });

    it('purge la corbeille après 30 jours : documents, versions et fichiers stockés', async () => {
      const f = (await upload(contribDR, space.dr, 'x', `Purge ${uniq()}.txt`).expect(201)).body;
      const folder = (
        await api(contribDR)
          .post(`/documents/spaces/${space.dr}/folders`, { name: `P ${uniq()}` })
          .expect(201)
      ).body;
      await runJobs();
      const stored = (
        await prisma.documentsFileVersion.findFirstOrThrow({ where: { fileId: f.id } })
      ).storedFileId;
      await api(contribDR).delete(`/documents/files/${f.id}`).expect(204);
      await api(contribDR).delete(`/documents/folders/${folder.id}`).expect(204);
      const old = new Date(Date.now() - (TRASH_DAYS + 1) * 24 * 60 * 60_000);
      await prisma.documentsFile.update({ where: { id: f.id }, data: { deletedAt: old } });
      await prisma.documentsFolder.update({ where: { id: folder.id }, data: { deletedAt: old } });

      const res = await documents.purgeTrash();
      expect(res.files).toBeGreaterThanOrEqual(1);
      expect(await prisma.documentsFile.findUnique({ where: { id: f.id } })).toBeNull();
      expect(await prisma.documentsFolder.findUnique({ where: { id: folder.id } })).toBeNull();
      expect(await prisma.storedFile.findUnique({ where: { id: stored } })).toBeNull();
      expect(
        await prisma.auditLog.count({ where: { action: 'documents.purged', objectId: f.id } }),
      ).toBe(1);
    });
  });

  describe('sans connexion (AD-11)', () => {
    it('le visiteur lit et télécharge le niveau « Ministère », et rien d’autre', async () => {
      const open = `Public ${uniq()}.pdf`;
      const internal = `Interne ${uniq()}.pdf`;
      const restricted = `Nommé ${uniq()}.pdf`;
      const restrictedToDept = `Direction nommée ${uniq()}.pdf`;
      const o = await upload(contribDR, space.dr, fixture('sample.pdf'), open, {
        accessLevel: 'ministry',
      }).expect(201);
      const i = await upload(contribDR, space.dr, fixture('sample.pdf'), internal).expect(201);
      await upload(contribDR, space.dr, fixture('sample.pdf'), restricted, {
        accessLevel: 'restricted',
        restrictedUsers: agentDR.id,
      }).expect(201);
      // Droit accordé à une direction : la ligne n'a pas d'agent ; un visiteur sans identifiant ne doit pas la voir.
      await upload(contribDR, space.dr, fixture('sample.pdf'), restrictedToDept, {
        accessLevel: 'restricted',
        restrictedDepartments: dt.id,
      }).expect(201);
      await runJobs();

      const anon = request(app.getHttpServer());
      const spaces = await anon.get('/api/documents/spaces').expect(200);
      expect(spaces.body.items.every((s: { canContribute: boolean }) => !s.canContribute)).toBe(
        true,
      );
      const list = await anon
        .get(`/api/documents/spaces/${space.dr}/files?pageSize=100`)
        .expect(200);
      const seen = names(list.body);
      expect(seen).toContain(open);
      expect(seen).not.toContain(internal);
      expect(seen).not.toContain(restricted);
      expect(seen).not.toContain(restrictedToDept);
      expect(list.body.space.canContribute).toBe(false);

      const detail = await anon.get(`/api/documents/files/${o.body.id}`).expect(200);
      expect(detail.body.abilities).toMatchObject({
        download: true,
        rename: false,
        delete: false,
        changeAccess: false,
      });
      await anon.get(`/api/documents/files/${o.body.id}/download`).expect(200);
      const log = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'documents.downloaded', objectId: o.body.id },
        orderBy: { occurredAt: 'desc' },
      });
      expect(log.userId).toBeNull(); // téléchargement anonyme : tracé sans agent, avec l'adresse IP
      await anon.get(`/api/documents/files/${i.body.id}`).expect(404);
      await anon.get(`/api/documents/files/${i.body.id}/download`).expect(404);

      const recent = await anon.get('/api/home').expect(200);
      const block = recent.body.blocks.find(
        (b: { id: string }) => b.id === 'documents.recent-documents',
      );
      expect(JSON.stringify(block)).not.toContain(internal);
    });

    it('le visiteur ne dépose, n’organise et ne consulte rien de personnel', async () => {
      const anon = request(app.getHttpServer());
      await anon
        .post(`/api/documents/spaces/${space.dr}/files`)
        .attach('file', Buffer.from('x'), 'x.txt')
        .expect(401);
      await anon.post(`/api/documents/spaces/${space.dr}/folders`).send({ name: 'x' }).expect(401);
      await anon.get('/api/documents/mine').expect(401);
      await anon.get('/api/documents/trash').expect(401);
      await anon.get(`/api/documents/spaces/${space.dr}/name-check?name=x.txt`).expect(401);
      await anon.get('/api/documents/recipients?q=ab').expect(401);
    });

    it('l’administrateur referme la lecture libre en retirant le droit au visiteur', async () => {
      const visitor = await prisma.role.findUniqueOrThrow({ where: { code: 'visitor' } });
      await prisma.rolePermission.delete({
        where: { roleId_permission: { roleId: visitor.id, permission: 'documents.read' } },
      });
      try {
        await request(app.getHttpServer()).get('/api/documents/spaces').expect(401);
      } finally {
        await prisma.rolePermission.create({
          data: { roleId: visitor.id, permission: 'documents.read' },
        });
      }
    });
  });

  describe('accueil (EF-12) et désactivation (EM-02)', () => {
    it('« Documents récents » ne montre que des documents accessibles', async () => {
      const secret = `Interne DR ${uniq()}.pdf`;
      await upload(contribDR, space.dr, fixture('sample.pdf'), secret).expect(201);
      await runJobs();
      const block = async (s: Session) => {
        const home = await api(s).get('/home').expect(200);
        const blocks = [
          ...(home.body.top ?? []),
          ...(home.body.main ?? []),
          ...(home.body.side ?? []),
          ...(home.body.blocks ?? []),
        ];
        return blocks.find((b: { id: string }) => b.id === 'documents.recent-documents');
      };
      const forDR = await block(agentDR);
      expect(forDR).toBeDefined();
      expect(JSON.stringify(forDR)).toContain(secret);
      expect(JSON.stringify(await block(agentDT))).not.toContain(secret);
    });

    it('le module désactivé répond 404 et son bloc disparaît, puis revient', async () => {
      await api(admin).patch('/admin/modules/documents', { enabled: false }).expect(200);
      try {
        await api(agentDR).get('/documents/spaces').expect(404);
        await upload(contribDR, space.dr, 'x', 'off.txt').expect(404);
      } finally {
        await api(admin).patch('/admin/modules/documents', { enabled: true }).expect(200);
      }
      await api(agentDR).get('/documents/spaces').expect(200);
    });
  });
});
