import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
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
import { SearchRegistry } from './search.registry.js';

class FakeScanner extends VirusScanner {
  async scan(data: Readable): Promise<ScanVerdict> {
    for await (const c of data) void c;
    return { infected: false };
  }
  async ping() {
    return true;
  }
}

type Session = Awaited<ReturnType<typeof loginAs>> & { id: string };
interface Hit {
  title: string;
  link: string;
}
interface Group {
  type: string;
  hits: Hit[];
  total: number;
  unavailable?: boolean;
}

/**
 * Critère d'acceptation de la phase 5 : la recherche ne renvoie jamais un contenu interdit à l'utilisateur.
 * Chaque type de contenu est essayé par chaque profil, avec un mot unique qui isole les données de ce test.
 */
describe.skipIf(!TEST_DATABASE_URL)('Recherche globale (EF-04, ES-03)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let jobs: JobQueue;
  const tag = `zebulon${randomUUID().replace(/-/g, '').slice(0, 8)}`;
  let owner: Session, colleague: Session, outsider: Session, admin: Session;
  let drSpace: string;
  let categoryId: string;
  let toolCategory: string;
  let appDomain: string;
  const created: { posts: string[]; tools: string[]; apps: string[] } = {
    posts: [],
    tools: [],
    apps: [],
  };

  const session = async (roles: string[], departmentId: string | null): Promise<Session> => {
    const u = await createUser(prisma, roles);
    if (departmentId) await prisma.user.update({ where: { id: u.id }, data: { departmentId } });
    return { ...(await loginAs(app, u)), id: u.id };
  };
  const search = (s: Session | null, q: string, extra = '') => {
    const req = s
      ? s.agent.get(`/api/search?q=${encodeURIComponent(q)}${extra}`)
      : request(app.getHttpServer()).get(`/api/search?q=${encodeURIComponent(q)}${extra}`);
    return req;
  };
  const groups = async (s: Session | null, q = tag): Promise<Record<string, string[]>> => {
    const body = (await search(s, q).expect(200)).body as { groups: Group[] };
    return Object.fromEntries(body.groups.map((g) => [g.type, g.hits.map((h) => h.title)]));
  };
  const upload = (s: Session, name: string, level: string) =>
    s.agent
      .post(`/api/documents/spaces/${drSpace}/files`)
      .set('x-csrf-token', s.csrf)
      .field('accessLevel', level)
      .attach('file', Buffer.from('%PDF-1.4\n%%EOF\n'), name);

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules(), {
      overrides: [{ provide: VirusScanner, useValue: new FakeScanner() }],
    });
    jobs = app.get(JobQueue);
    const dr = await prisma.department.findUniqueOrThrow({ where: { code: 'DR' } });
    const dt = await prisma.department.findUniqueOrThrow({ where: { code: 'DT' } });
    drSpace = (await prisma.documentsSpace.findFirstOrThrow({ where: { departmentId: dr.id } })).id;
    [owner, colleague, outsider, admin] = await Promise.all([
      session(['agent', 'contributor'], dr.id),
      session(['agent'], dr.id),
      session(['agent'], dt.id),
      session(['admin'], null),
    ]);
    categoryId = (await prisma.category.findFirstOrThrow({ where: { kind: 'news' } })).id;
    toolCategory = (await prisma.category.findFirstOrThrow({ where: { kind: 'tool' } })).id;
    appDomain = (await prisma.category.findFirstOrThrow({ where: { kind: 'application' } })).id;

    // Documents : trois niveaux d'accès, plus un fichier jamais analysé.
    await upload(owner, `${tag}-ministere.pdf`, 'ministry').expect(201);
    await upload(owner, `${tag}-direction.pdf`, 'department').expect(201);
    await upload(owner, `${tag}-restreint.pdf`, 'restricted').expect(201);
    await prisma.job.updateMany({
      where: { type: SCAN_JOB, status: 'pending' },
      data: { runAt: new Date() },
    });
    await jobs.drain();
    await upload(owner, `${tag}-attente.pdf`, 'ministry').expect(201);

    // Actualités : publiée, brouillon, en attente, différée, expirée.
    const now = Date.now();
    const post = async (title: string, extra: Record<string, unknown>) => {
      const p = await prisma.newsPost.create({
        data: {
          title,
          body: '<p>x</p>',
          bodyText: `Texte de ${title}`,
          categoryId,
          authorId: owner.id,
          ...extra,
        } as never,
      });
      created.posts.push(p.id);
    };
    await post(`${tag} publiée`, { status: 'published', publishAt: new Date(now - 60_000) });
    await post(`${tag} brouillon`, { status: 'draft' });
    await post(`${tag} soumise`, { status: 'submitted' });
    await post(`${tag} différée`, { status: 'published', publishAt: new Date(now + 3_600_000) });
    await post(`${tag} expirée`, {
      status: 'published',
      publishAt: new Date(now - 7_200_000),
      expiresAt: new Date(now - 3_600_000),
    });
    await post(`Réunion ${tag} accentuée`, {
      status: 'published',
      publishAt: new Date(now - 30_000),
    });

    // Outils : actif avec version saine, actif sans version, version non analysée, retiré.
    const tool = async (name: string, active: boolean, scan?: string) => {
      const t = await prisma.toolsTool.create({
        data: {
          name,
          abbreviation: 'ZZ',
          categoryId: toolCategory,
          description: `Outil ${name}`,
          platforms: ['Windows'],
          active,
        },
      });
      created.tools.push(t.id);
      if (scan)
        await prisma.toolsVersion.create({
          data: {
            toolId: t.id,
            version: '1.0',
            storedFileId: randomUUID(),
            name: 'x.exe',
            extension: 'exe',
            sizeBytes: 1n,
            sha256: 'a'.repeat(64),
            scanStatus: scan,
            uploadedById: admin.id,
          },
        });
    };
    await tool(`${tag} outil sain`, true, 'clean');
    await tool(`${tag} outil sans version`, true);
    await tool(`${tag} outil infecté`, true, 'infected');
    await tool(`${tag} outil retiré`, false, 'clean');

    // Applications : visible, masquée.
    for (const [name, visible] of [
      [`${tag} appli visible`, true],
      [`${tag} appli masquée`, false],
    ] as const) {
      const a = await prisma.applicationsApp.create({
        data: {
          name,
          abbreviation: 'ZZ',
          domainId: appDomain,
          description: `Appli ${name}`,
          service: 'DSSI',
          url: 'x',
          visible,
        },
      });
      created.apps.push(a.id);
    }
  });
  afterAll(async () => {
    await prisma?.job.deleteMany({ where: { type: SCAN_JOB, status: 'pending' } });
    await prisma?.documentsFileAccess.deleteMany({});
    await prisma?.documentsFileVersion.deleteMany({});
    await prisma?.documentsFile.deleteMany({ where: { name: { startsWith: tag } } });
    await prisma?.storedFile.deleteMany({ where: { ownerModule: 'documents' } });
    await prisma?.newsPost.deleteMany({ where: { id: { in: created.posts } } });
    await prisma?.toolsVersion.deleteMany({ where: { toolId: { in: created.tools } } });
    await prisma?.toolsTool.deleteMany({ where: { id: { in: created.tools } } });
    await prisma?.applicationsApp.deleteMany({ where: { id: { in: created.apps } } });
    await app?.close();
    await prisma?.$disconnect();
  });

  const sorted = (a: string[] = []) => [...a].sort();

  it('documents : chacun ne voit que ce que ses droits permettent, jamais un fichier non analysé', async () => {
    const mine = sorted((await groups(owner)).documents);
    expect(mine).toEqual(
      sorted([`${tag}-ministere.pdf`, `${tag}-direction.pdf`, `${tag}-restreint.pdf`]),
    );
    // Un collègue de la direction : « Ministère » et « Direction », pas « Restreint ».
    expect(sorted((await groups(colleague)).documents)).toEqual(
      sorted([`${tag}-ministere.pdf`, `${tag}-direction.pdf`]),
    );
    // Un agent d'une autre direction et un visiteur : « Ministère » seulement.
    expect((await groups(outsider)).documents).toEqual([`${tag}-ministere.pdf`]);
    expect((await groups(null)).documents).toEqual([`${tag}-ministere.pdf`]);
    // L'administrateur voit tout ce qui est disponible, et pas le fichier en attente.
    expect(sorted((await groups(admin)).documents)).toEqual(sorted(mine));
    for (const s of [owner, colleague, outsider, admin, null])
      expect((await groups(s, `${tag}-attente`)).documents ?? []).toEqual([]);
  });

  it('actualités : seulement les publications publiées, échues et non expirées, pour tout le monde', async () => {
    for (const s of [owner, colleague, outsider, admin, null]) {
      expect(sorted((await groups(s)).news)).toEqual(
        sorted([`${tag} publiée`, `Réunion ${tag} accentuée`]),
      );
    }
  });

  it('outils : actifs avec une version saine seulement', async () => {
    for (const s of [owner, outsider, admin, null]) {
      expect((await groups(s)).tools).toEqual([`${tag} outil sain`]);
    }
  });

  it('applications : fiches visibles seulement, même pour l’administrateur', async () => {
    for (const s of [owner, outsider, admin, null]) {
      expect((await groups(s)).applications).toEqual([`${tag} appli visible`]);
    }
  });

  it('ignore les accents et la casse, et groupe les résultats par type', async () => {
    const found = await groups(owner, `REUNION ${tag}`);
    expect(found.news).toEqual([`Réunion ${tag} accentuée`]);
    const body = (await search(owner, tag).expect(200)).body as {
      groups: Group[];
      total: number;
    };
    expect(body.groups.map((g) => g.type)).toEqual([
      'news',
      'documentation', // les textes publiés ; aucun ne porte ce mot
      'statistics', // les publications ; aucune ne porte ce mot
      'documents',
      'tools',
      'applications',
      'directory', // l'Annuaire répond aux agents ; aucun agent ne porte ce mot
      'support', // les demandes d'assistance : un agent ne trouve que les siennes ; aucune ne porte ce mot
      'training', // le catalogue des formations ; aucune ne porte ce mot
    ]);
    expect(body.total).toBe(2 + 3 + 1 + 1);
  });

  it('un type précis est paginé ; une requête trop courte ou trop longue est refusée', async () => {
    const one = (await search(owner, tag, '&type=documents').expect(200)).body as {
      groups: Group[];
    };
    expect(one.groups.map((g) => g.type)).toEqual(['documents']);
    await search(owner, 'a').expect(400);
    await search(owner, 'x'.repeat(101)).expect(400);
    await search(owner, tag, '&type=inconnu').expect(200);
  });

  it('un texte piégé reste un texte : jokers, guillemets et SQL ne trouvent rien et ne cassent rien', async () => {
    for (const q of ['%%', '__', "'; DROP TABLE users; --", '\\\\', 'a" OR "1"="1']) {
      const body = (await search(owner, q).expect(200)).body as { total: number };
      expect(body.total).toBe(0);
    }
    expect(await prisma.user.count()).toBeGreaterThan(0);
  });

  it('un module désactivé disparaît des résultats, sans redémarrage (EM-02)', async () => {
    const toggle = (enabled: boolean) =>
      admin.agent
        .patch('/api/admin/modules/tools')
        .set('x-csrf-token', admin.csrf)
        .send({ enabled })
        .expect(200);
    await toggle(false);
    try {
      expect((await groups(owner)).tools).toBeUndefined();
      expect((await groups(owner)).news).toBeDefined();
    } finally {
      await toggle(true);
    }
    expect((await groups(owner)).tools).toEqual([`${tag} outil sain`]);
  });

  it('un fournisseur en panne n’empêche pas les autres groupes de répondre', async () => {
    app.get(SearchRegistry).register('news', 'zz-broken', {
      label: 'Cassé',
      order: 99,
      permission: 'news.read',
      search: async () => {
        throw new Error('panne simulée');
      },
    });
    const body = (await search(owner, tag).expect(200)).body as { groups: Group[] };
    expect(body.groups.find((g) => g.type === 'zz-broken')).toMatchObject({
      unavailable: true,
      hits: [],
    });
    expect(body.groups.find((g) => g.type === 'documents')!.hits.length).toBeGreaterThan(0);
  });
});
