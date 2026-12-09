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

describe.skipIf(!TEST_DATABASE_URL)('module Documentation (DOC-01 à DOC-07)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let jobs: JobQueue;
  let agent: Session, other: Session, editor: Session;

  const session = async (roles: string[]): Promise<Session> => {
    const user = await createUser(prisma, roles);
    return { ...(await loginAs(app, user)), id: user.id };
  };
  const send = (s: Session, method: 'post' | 'patch' | 'delete', path: string, body?: object) => {
    const r = s.agent[method](`/api${path}`).set('X-CSRF-Token', s.csrf);
    return body === undefined ? r : r.send(body);
  };
  const tag = () => Math.random().toString(36).slice(2, 8);
  const draft = async (extra: Record<string, unknown> = {}) =>
    (
      await send(editor, 'post', '/documentation/texts', {
        title: `Décret ${tag()}`,
        kind: 'decree',
        summary: 'Organisation de la direction des routes.',
        reference: `Décret n° 2026-${tag()}`,
        effectiveOn: '2026-03-01',
        ...extra,
      }).expect(201)
    ).body;
  const attach = (s: Session, id: string, content: Buffer | string, name = 'texte.pdf') =>
    s.agent
      .post(`/api/documentation/texts/${id}/file`)
      .set('X-CSRF-Token', s.csrf)
      .attach('file', Buffer.from(content), name);
  const scanAll = async () => {
    await prisma.job.updateMany({
      where: { type: SCAN_JOB, status: 'pending' },
      data: { runAt: new Date() },
    });
    await jobs.drain();
  };
  /** Brouillon avec un fichier sain, prêt à publier. */
  const ready = async (extra: Record<string, unknown> = {}) => {
    const t = await draft(extra);
    await attach(editor, t.id, PDF).expect(201);
    await scanAll();
    return t;
  };
  const published = async (extra: Record<string, unknown> = {}) => {
    const t = await ready(extra);
    return (await send(editor, 'post', `/documentation/texts/${t.id}/publish`).expect(200)).body;
  };
  const idsOf = async (s: Session, query = '') =>
    (
      (await s.agent.get(`/api/documentation/texts?pageSize=50${query}`).expect(200)).body
        .items as { id: string }[]
    ).map((i) => i.id);

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules(), {
      overrides: [{ provide: VirusScanner, useValue: new FakeScanner() }],
    });
    jobs = app.get(JobQueue);
    [agent, other, editor] = await Promise.all([
      session(['agent']),
      session(['agent']),
      session(['agent', 'editor']),
    ]);
  });
  afterAll(async () => {
    await prisma?.job.deleteMany({ where: { type: SCAN_JOB, status: 'pending' } });
    await app.close();
    await prisma.$disconnect();
  });

  describe('accès (ES-03)', () => {
    it('refuse un visiteur non connecté', async () => {
      const anon = request(app.getHttpServer());
      await anon.get('/api/documentation/texts').expect(401);
      await anon.get('/api/documentation/years').expect(401);
    });

    it('un agent lit mais ne gère pas : créer, modifier, publier, supprimer, joindre un fichier', async () => {
      const t = await published();
      await agent.agent.get('/api/documentation/texts').expect(200);
      await send(agent, 'post', '/documentation/texts', {
        title: 'Titre correct',
        kind: 'guide',
        summary: 'Résumé correct',
      }).expect(403);
      await send(agent, 'patch', `/documentation/texts/${t.id}`, { title: 'Autre titre' }).expect(
        403,
      );
      await send(agent, 'post', `/documentation/texts/${t.id}/repeal`).expect(403);
      await send(agent, 'post', `/documentation/texts/${t.id}/unpublish`).expect(403);
      await send(agent, 'delete', `/documentation/texts/${t.id}`).expect(403);
      await attach(agent, t.id, PDF).expect(403);
      await agent.agent.get('/api/documentation/texts?scope=all').expect(403);
    });

    it('valide la saisie', async () => {
      await send(editor, 'post', '/documentation/texts', {
        title: 'x',
        kind: 'x',
        summary: '',
      }).expect(400);
      await send(editor, 'post', '/documentation/texts', {
        title: 'Titre correct',
        kind: 'decree',
        summary: 'Résumé correct',
        effectiveOn: '01/03/2026',
      }).expect(400);
      await send(editor, 'post', '/documentation/texts', {
        title: 'Titre correct',
        kind: 'decree',
        summary: 'Résumé correct',
        extra: 1,
      }).expect(400);
    });
  });

  describe('brouillons et publication (DOC-02, DOC-04, DOC-05)', () => {
    it('un brouillon est invisible des agents (liste, détail, fichier) et visible du responsable', async () => {
      const t = await ready();
      expect(await idsOf(agent)).not.toContain(t.id);
      expect(await idsOf(editor)).not.toContain(t.id); // « publiés » par défaut, même pour le responsable
      expect(await idsOf(editor, '&scope=all')).toContain(t.id);
      await agent.agent.get(`/api/documentation/texts/${t.id}`).expect(404);
      await agent.agent.get(`/api/documentation/texts/${t.id}/file`).expect(404);
      const seen = (await editor.agent.get(`/api/documentation/texts/${t.id}`).expect(200)).body;
      expect(seen.status).toBe('draft');
      expect(seen.file.scanStatus).toBe('clean');
    });

    it('ne se publie qu’avec un fichier sain', async () => {
      const t = await draft();
      await send(editor, 'post', `/documentation/texts/${t.id}/publish`).expect(409); // pas de fichier
      await attach(editor, t.id, PDF).expect(201);
      await send(editor, 'post', `/documentation/texts/${t.id}/publish`).expect(409); // analyse en cours
      await scanAll();
      const pub = (await send(editor, 'post', `/documentation/texts/${t.id}/publish`).expect(200))
        .body;
      expect(pub.status).toBe('in_force');
      expect(pub.publishedAt).not.toBeNull();
      await send(editor, 'post', `/documentation/texts/${t.id}/publish`).expect(409); // déjà publié
      expect(await idsOf(agent)).toContain(t.id);
    });

    it('un fichier infecté est refusé à la publication et n’est servi à personne', async () => {
      const t = await draft();
      await attach(editor, t.id, EICAR, 'virus.txt').expect(201);
      await scanAll();
      await send(editor, 'post', `/documentation/texts/${t.id}/publish`).expect(409);
      expect(
        (await editor.agent.get(`/api/documentation/texts/${t.id}`).expect(200)).body.file
          .scanStatus,
      ).toBe('infected');
      await editor.agent.get(`/api/documentation/texts/${t.id}/file`).expect(404);
      const notes = await prisma.notification.findMany({
        where: { userId: editor.id, type: 'documentation.quarantined' },
      });
      expect(notes.length).toBeGreaterThan(0);
    });

    it('un texte publié dont le fichier est remplacé par un fichier infecté repasse en brouillon', async () => {
      const t = await published();
      await attach(editor, t.id, EICAR, 'virus.txt').expect(201);
      await scanAll();
      expect(await idsOf(agent)).not.toContain(t.id);
      await agent.agent.get(`/api/documentation/texts/${t.id}/file`).expect(404);
    });

    it('abroge, remet en brouillon, et ne supprime qu’un brouillon', async () => {
      const t = await published();
      await send(editor, 'delete', `/documentation/texts/${t.id}`).expect(409);
      const rep = (await send(editor, 'post', `/documentation/texts/${t.id}/repeal`).expect(200))
        .body;
      expect(rep.status).toBe('repealed');
      await send(editor, 'post', `/documentation/texts/${t.id}/repeal`).expect(409);
      // Un texte abrogé reste lisible et téléchargeable.
      await agent.agent.get(`/api/documentation/texts/${t.id}`).expect(200);
      await agent.agent.get(`/api/documentation/texts/${t.id}/file`).expect(200);
      const back = (
        await send(editor, 'post', `/documentation/texts/${t.id}/unpublish`).expect(200)
      ).body;
      expect(back.status).toBe('draft');
      await send(editor, 'post', `/documentation/texts/${t.id}/unpublish`).expect(409);
      await send(editor, 'delete', `/documentation/texts/${t.id}`).expect(204);
      await editor.agent.get(`/api/documentation/texts/${t.id}`).expect(404);
    });

    it('modifie un texte ; un champ vidé reste vide', async () => {
      const t = await draft();
      const up = (
        await send(editor, 'patch', `/documentation/texts/${t.id}`, {
          title: 'Titre modifié',
          reference: null,
          effectiveOn: null,
        }).expect(200)
      ).body;
      expect(up.title).toBe('Titre modifié');
      expect(up.reference).toBeNull();
      expect(up.effectiveOn).toBeNull();
      await send(editor, 'patch', `/documentation/texts/${t.id}`, {}).expect(400);
    });
  });

  describe('remplacement (DOC-02)', () => {
    it('publier un texte qui en remplace un autre abroge l’ancien et relie les deux', async () => {
      const old = await published({ title: `Circulaire ancienne ${tag()}` });
      const next = await ready({ title: `Circulaire nouvelle ${tag()}`, replacesId: old.id });
      // Tant que le nouveau n'est pas publié, l'ancien reste en vigueur.
      expect(
        (await agent.agent.get(`/api/documentation/texts/${old.id}`).expect(200)).body.status,
      ).toBe('in_force');
      await send(editor, 'post', `/documentation/texts/${next.id}/publish`).expect(200);
      const oldNow = (await agent.agent.get(`/api/documentation/texts/${old.id}`).expect(200)).body;
      expect(oldNow.status).toBe('repealed');
      expect(oldNow.replacedBy).toMatchObject({ id: next.id });
      const nextNow = (await agent.agent.get(`/api/documentation/texts/${next.id}`).expect(200))
        .body;
      expect(nextNow.replaces).toMatchObject({ id: old.id, status: 'repealed' });
    });

    it('refuse un remplacement de soi-même, d’un texte inconnu ou en boucle', async () => {
      const a = await draft();
      const b = await draft({ replacesId: a.id });
      await send(editor, 'patch', `/documentation/texts/${a.id}`, { replacesId: a.id }).expect(400);
      await send(editor, 'patch', `/documentation/texts/${a.id}`, { replacesId: b.id }).expect(400);
      await send(editor, 'patch', `/documentation/texts/${a.id}`, {
        replacesId: '00000000-0000-4000-8000-000000000000',
      }).expect(400);
    });

    it('un brouillon n’apparaît pas dans l’historique vu par un lecteur', async () => {
      const old = await published();
      const next = await draft({ replacesId: old.id });
      expect(next.replaces.id).toBe(old.id);
      const seen = (await agent.agent.get(`/api/documentation/texts/${old.id}`).expect(200)).body;
      expect(seen.replacedBy).toBeNull();
      const mgr = (await editor.agent.get(`/api/documentation/texts/${old.id}`).expect(200)).body;
      expect(mgr.replacedBy).toMatchObject({ id: next.id });
    });
  });

  describe('liste, filtres et fichier (DOC-03, DOC-05)', () => {
    it('filtre par type, statut, année et recherche (sans tenir compte des accents)', async () => {
      const word = `zxqv${tag()}`;
      const law = await published({
        title: `Loi sur l’aménagement ${word}`,
        kind: 'law',
        signedOn: '2019-05-10',
        effectiveOn: '2019-06-01',
      });
      const guide = await published({
        title: `Guide du déplacement ${word}`,
        kind: 'guide',
        effectiveOn: '2025-01-15',
      });
      const ids = await idsOf(agent, `&q=${word}`);
      expect(ids).toEqual(expect.arrayContaining([law.id, guide.id]));
      expect(await idsOf(agent, `&q=${word}&kind=law`)).toEqual([law.id]);
      expect(await idsOf(agent, `&q=amenagement ${word}`)).toEqual([law.id]);
      expect(await idsOf(agent, `&q=${word}&year=2019`)).toEqual([law.id]);
      expect(await idsOf(agent, `&q=${word}&year=2025`)).toEqual([guide.id]);
      expect(await idsOf(agent, `&q=${word}&status=in_force`)).toHaveLength(2);
      expect(await idsOf(agent, `&q=${word}&status=draft`)).toEqual([]);
      const years = (await agent.agent.get('/api/documentation/years').expect(200)).body
        .items as number[];
      expect(years).toEqual(expect.arrayContaining([2019, 2025]));
      expect([...years].sort((a, b) => b - a)).toEqual(years);
    });

    it('trie du plus récent au plus ancien et pagine', async () => {
      const word = `zxqv${tag()}`;
      const a = await published({ title: `Ancien ${word}`, effectiveOn: '2010-01-01' });
      const b = await published({ title: `Récent ${word}`, effectiveOn: '2024-01-01' });
      const page = (
        await agent.agent.get(`/api/documentation/texts?q=${word}&pageSize=1`).expect(200)
      ).body;
      expect(page.total).toBe(2);
      expect(page.items.map((i: { id: string }) => i.id)).toEqual([b.id]);
      const page2 = (
        await agent.agent.get(`/api/documentation/texts?q=${word}&pageSize=1&page=2`).expect(200)
      ).body;
      expect(page2.items.map((i: { id: string }) => i.id)).toEqual([a.id]);
    });

    it('sert le fichier sain aux lecteurs, compte et trace chaque téléchargement', async () => {
      const t = await published();
      await agent.agent.get(`/api/documentation/texts/${t.id}/file`).expect(200);
      await other.agent.get(`/api/documentation/texts/${t.id}/file`).expect(200);
      // Le compteur et le journal sont écrits juste après l'envoi du fichier : on attend qu'ils soient là.
      await vi.waitFor(async () => {
        const seenByManager = (
          await editor.agent.get(`/api/documentation/texts/${t.id}`).expect(200)
        ).body;
        expect(seenByManager.downloads).toBe(2);
        expect(
          await prisma.auditLog.count({
            where: { action: 'documentation.file_downloaded', objectId: t.id },
          }),
        ).toBe(2);
      });
      // Les lecteurs ne voient pas le compteur.
      expect(
        (await agent.agent.get(`/api/documentation/texts/${t.id}`).expect(200)).body.downloads,
      ).toBeUndefined();
    });

    it('un lecteur ne voit pas le fichier tant qu’il n’est pas analysé', async () => {
      const t = await published();
      // Remplacement : le nouveau fichier est en attente d'analyse.
      await attach(editor, t.id, PDF, 'v2.pdf').expect(201);
      const seen = (await agent.agent.get(`/api/documentation/texts/${t.id}`).expect(200)).body;
      expect(seen.file).toBeNull();
      await agent.agent.get(`/api/documentation/texts/${t.id}/file`).expect(404);
      await scanAll();
      expect(
        (await agent.agent.get(`/api/documentation/texts/${t.id}`).expect(200)).body.file.name,
      ).toBe('v2.pdf');
    });
  });

  describe('recherche globale (DOC-06) et journal (DOC-07)', () => {
    it('ne renvoie que les textes publiés, jamais un brouillon, même au responsable', async () => {
      const word = `zxqv${tag()}`;
      const pub = await published({ title: `Procédure d’achat ${word}` });
      const brouillon = await draft({ title: `Procédure secrète ${word}` });
      const groupIds = async (s: Session) =>
        (
          (await s.agent.get(`/api/search?q=${word}&type=documentation`).expect(200)).body as {
            groups: { type: string; hits: { id: string }[] }[];
          }
        ).groups
          .filter((g) => g.type === 'documentation')
          .flatMap((g) => g.hits.map((h) => h.id));
      for (const s of [agent, editor]) {
        const found = await groupIds(s);
        expect(found).toContain(pub.id);
        expect(found).not.toContain(brouillon.id);
      }
      await request(app.getHttpServer()).get(`/api/search?q=${word}`).expect(200);
    });

    it('journalise création, modification, publication, abrogation, fichier et suppression', async () => {
      const t = await draft();
      await send(editor, 'patch', `/documentation/texts/${t.id}`, {
        summary: 'Résumé modifié',
      }).expect(200);
      await attach(editor, t.id, PDF).expect(201);
      await scanAll();
      await send(editor, 'post', `/documentation/texts/${t.id}/publish`).expect(200);
      await send(editor, 'post', `/documentation/texts/${t.id}/repeal`).expect(200);
      await send(editor, 'post', `/documentation/texts/${t.id}/unpublish`).expect(200);
      await send(editor, 'delete', `/documentation/texts/${t.id}`).expect(204);
      const actions = (
        await prisma.auditLog.findMany({ where: { objectId: t.id }, select: { action: true } })
      ).map((e) => e.action);
      expect(actions).toEqual(
        expect.arrayContaining([
          'documentation.created',
          'documentation.updated',
          'documentation.file_added',
          'documentation.published',
          'documentation.repealed',
          'documentation.unpublished',
          'documentation.deleted',
        ]),
      );
    });
  });
});
