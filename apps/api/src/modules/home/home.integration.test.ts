import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../core/database/prisma-client.js';
import { seedCore } from '../../core/database/seed-core.js';
import { HomeBlockRegistry } from '../../core/home/home-block.registry.js';
import { discoverModules, type DiscoveredModule } from '../../core/modules/discovery.js';
import { manifestSchema } from '../../core/modules/manifest.js';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';

type Session = Awaited<ReturnType<typeof loginAs>> & { id: string };
type Block = {
  id: string;
  module: string;
  title: string;
  order: number;
  column: string;
  data?: unknown;
  error?: boolean;
};

/** Module fictif dont le bloc d'accueil tombe en panne : il ne doit pas casser la page. */
const fragile: DiscoveredModule = {
  manifest: manifestSchema.parse({
    id: 'zz-fragile',
    name: 'Module fragile',
    version: '1.0.0',
    minCoreVersion: '1.1.0',
    route: '/zz-fragile',
    row: 'complementary',
    order: 98,
    homeBlocks: [{ id: 'broken', title: 'Bloc cassé', order: 1, column: 'side' }],
  }),
  dir: '',
};

describe.skipIf(!TEST_DATABASE_URL)('page d’accueil (EF-10 à EF-14)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let admin: Session, agent: Session, editor1: Session, editor2: Session, contributor: Session;

  const session = async (roles: string[]): Promise<Session> => {
    const user = await createUser(prisma, roles);
    return { ...(await loginAs(app, user)), id: user.id };
  };
  const send = (
    s: Session,
    method: 'post' | 'patch' | 'put' | 'delete',
    path: string,
    body?: object,
  ) => {
    const r = s.agent[method](`/api${path}`).set('X-CSRF-Token', s.csrf);
    return body === undefined ? r : r.send(body);
  };
  const home = async (s: Session) =>
    (await s.agent.get('/api/home').expect(200)).body as {
      greeting: { firstName: string };
      actions: { id: string; label: string; route: string }[];
      quickLinks: { id: string; name: string; route: string; description: string | null }[];
      blocks: Block[];
    };
  const block = (h: { blocks: Block[] }, id: string) => h.blocks.find((b) => b.id === id);
  const categoryId = async () =>
    (
      (await admin.agent.get('/api/news/categories')).body.items as { id: string; name: string }[]
    ).find((c) => c.name === 'Informatique')!.id;
  const publish = async (writer: Session, by: Session, extra: Record<string, unknown> = {}) => {
    const post = (
      await send(writer, 'post', '/news', {
        title: `T-${randomUUID().slice(0, 8)}`,
        body: '<p>Texte</p>',
        categoryId: await categoryId(),
      }).expect(201)
    ).body;
    await send(writer, 'post', `/news/${post.id}/submit`).expect(200);
    return (await send(by, 'post', `/news/${post.id}/publish`, extra).expect(200)).body;
  };

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp([...(await discoverModules()), fragile]);
    app.get(HomeBlockRegistry).register('zz-fragile', 'broken', async () => {
      throw new Error('panne simulée');
    });
    [admin, agent, editor1, editor2, contributor] = await Promise.all([
      session(['agent', 'admin']),
      session(['agent']),
      session(['agent', 'editor']),
      session(['agent', 'editor']),
      session(['agent', 'contributor']),
    ]);
  });
  afterAll(async () => {
    await send(admin, 'delete', '/home/quick-links');
    await prisma.module.deleteMany({ where: { code: 'zz-fragile' } });
    await prisma.setting.deleteMany({ where: { key: 'modules.zz-fragile.permissions' } });
    await app.close();
    await prisma.$disconnect();
  });

  describe('sans connexion (AD-11)', () => {
    it('ouvre l’accueil au visiteur : sans salutation nominative ni bouton d’action', async () => {
      const res = await request(app.getHttpServer()).get('/api/home').expect(200);
      expect(res.body.greeting.firstName).toBeNull();
      expect(res.body.actions).toEqual([]);
      expect(res.body.quickLinks.map((l: { id: string }) => l.id)).toContain('news');
    });

    it('referme l’accueil quand l’administrateur retire le droit au visiteur', async () => {
      const visitor = await prisma.role.findUniqueOrThrow({ where: { code: 'visitor' } });
      await prisma.rolePermission.delete({
        where: { roleId_permission: { roleId: visitor.id, permission: 'home.read' } },
      });
      try {
        await request(app.getHttpServer()).get('/api/home').expect(401);
      } finally {
        await prisma.rolePermission.create({
          data: { roleId: visitor.id, permission: 'home.read' },
        });
      }
    });
  });

  describe('salutation et accès rapides (EF-10, EF-11)', () => {
    it('salue l’utilisateur par son prénom', async () => {
      expect((await home(agent)).greeting.firstName).toBe('Awa');
    });

    it('propose par défaut les pages principales actives, dans l’ordre du menu, sans Accueil ni Administration', async () => {
      const links = (await home(agent)).quickLinks;
      expect(links.map((l) => l.id)).toEqual(['news', 'documents', 'tools', 'applications']);
      expect(links[0]).toMatchObject({ name: 'Actualités et annonces', route: '/actualites' });
      expect(links[0]!.description).toBeTruthy();
    });

    it('un module désactivé disparaît des accès rapides (EF-14)', async () => {
      await send(admin, 'patch', '/admin/modules/tools', { enabled: false }).expect(200);
      try {
        expect((await home(agent)).quickLinks.map((l) => l.id)).not.toContain('tools');
      } finally {
        await send(admin, 'patch', '/admin/modules/tools', { enabled: true }).expect(200);
      }
      expect((await home(agent)).quickLinks.map((l) => l.id)).toContain('tools');
    });

    it('l’administrateur choisit et ordonne les accès rapides ; l’ordre s’applique à tous, et l’on peut revenir au défaut', async () => {
      const cfg = (await admin.agent.get('/api/home/quick-links').expect(200)).body;
      expect(cfg).toMatchObject({ custom: false });
      expect(cfg.available.map((m: { id: string }) => m.id)).toEqual(
        expect.arrayContaining(['news', 'documents', 'tools', 'applications', 'admin']),
      );

      const saved = (
        await send(admin, 'put', '/home/quick-links', {
          moduleIds: ['applications', 'news', 'admin'],
        }).expect(200)
      ).body;
      expect(saved).toMatchObject({ moduleIds: ['applications', 'news', 'admin'], custom: true });
      // L'agent ne voit pas Administration (non destinataire) : le raccourci lui est retiré.
      expect((await home(agent)).quickLinks.map((l) => l.id)).toEqual(['applications', 'news']);
      expect((await home(admin)).quickLinks.map((l) => l.id)).toEqual([
        'applications',
        'news',
        'admin',
      ]);

      const audit = await prisma.auditLog.findFirst({
        where: { userId: admin.id, action: 'home.quick_links_changed' },
        orderBy: { occurredAt: 'desc' },
      });
      expect(audit?.details).toEqual({ moduleIds: ['applications', 'news', 'admin'] });

      await send(admin, 'delete', '/home/quick-links').expect(200);
      expect((await home(agent)).quickLinks.map((l) => l.id)).toEqual([
        'news',
        'documents',
        'tools',
        'applications',
      ]);
    });

    it('refuse une page inconnue, une page « bientôt disponible », un doublon ; réservé à l’administrateur', async () => {
      await send(admin, 'put', '/home/quick-links', { moduleIds: ['inconnu'] }).expect(400);
      await send(admin, 'put', '/home/quick-links', { moduleIds: ['assistant'] }).expect(400);
      await send(admin, 'put', '/home/quick-links', { moduleIds: ['news', 'news'] }).expect(400);
      await send(admin, 'put', '/home/quick-links', { moduleIds: ['news'], autre: 1 }).expect(400);
      await send(editor1, 'put', '/home/quick-links', { moduleIds: ['news'] }).expect(403);
      await agent.agent.get('/api/home/quick-links').expect(403);
      await agent.agent.put('/api/home/quick-links').send({ moduleIds: [] }).expect(403); // sans jeton CSRF non plus
    });
  });

  describe('actions d’accueil', () => {
    it('« Publier une actualité » n’est proposé qu’à ceux qui peuvent rédiger, tant que le module est actif', async () => {
      const expected = {
        id: 'news.publish',
        label: 'Publier une actualité',
        route: '/actualites/nouvelle',
      };
      // Les actions des autres modules (« Demander de l'aide ») ne sont pas l'objet de ce test.
      const news = async (u: Parameters<typeof home>[0]) =>
        (await home(u)).actions.filter((a) => a.id.startsWith('news.'));
      expect(await news(contributor)).toEqual([expected]);
      expect(await news(editor1)).toEqual([expected]);
      expect(await news(agent)).toEqual([]);

      await send(admin, 'patch', '/admin/modules/news', { enabled: false }).expect(200);
      try {
        expect(await news(contributor)).toEqual([]);
      } finally {
        await send(admin, 'patch', '/admin/modules/news', { enabled: true }).expect(200);
      }
    });
  });

  describe('blocs des modules (EF-12, EF-13, EF-14)', () => {
    it('assemble les blocs déclarés par les manifestes, triés par ordre', async () => {
      const h = await home(agent);
      expect(h.blocks.map((b) => b.id)).toEqual(
        expect.arrayContaining(['news.pinned', 'news.recent-news', 'news.agenda']),
      );
      const orders = h.blocks.map((b) => b.order);
      expect(orders).toEqual([...orders].sort((a, b) => a - b));
      expect(block(h, 'news.pinned')).toMatchObject({
        module: 'news',
        title: 'À la une',
        column: 'main',
      });
      expect(block(h, 'news.agenda')).toMatchObject({ column: 'side' });
    });

    it('« À la une » : l’annonce épinglée, vide tant qu’il n’y en a pas', async () => {
      await send(editor1, 'post', '/news/events', { title: 'x', date: '2030-01-01' }); // sans effet sur ce bloc
      const post = await publish(contributor, editor2, { pinned: true });
      const pinned = block(await home(agent), 'news.pinned')!.data as { id: string; title: string };
      expect(pinned).toMatchObject({ id: post.id, title: post.title });

      await send(editor2, 'post', `/news/${post.id}/archive`).expect(200);
      expect(block(await home(agent), 'news.pinned')!.data).toBeNull();
    });

    it('« Actualités récentes » : les 5 dernières publiées, plus récentes d’abord, sans brouillon', async () => {
      const posts: { id: string }[] = [];
      for (let i = 0; i < 6; i++) posts.push(await publish(contributor, i % 2 ? editor1 : editor2));
      const draft = (
        await send(contributor, 'post', '/news', {
          title: 'Brouillon invisible',
          body: '<p>x</p>',
          categoryId: await categoryId(),
        }).expect(201)
      ).body;

      const items = block(await home(agent), 'news.recent-news')!.data as {
        id: string;
        excerpt: string;
      }[];
      expect(items).toHaveLength(5);
      expect(items.map((i) => i.id)).toEqual(
        posts
          .slice(1)
          .reverse()
          .map((p) => p.id),
      );
      expect(items.map((i) => i.id)).not.toContain(draft.id);
      expect(items[0]).toHaveProperty('excerpt');
      expect(items[0]).not.toHaveProperty('body'); // l'accueil ne sert que des extraits
    });

    it('« Agenda » : les prochains événements, les plus proches d’abord, sans les passés', async () => {
      const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
      const [far, near, past] = [
        `F-${randomUUID().slice(0, 6)}`,
        `N-${randomUUID().slice(0, 6)}`,
        `P-${randomUUID().slice(0, 6)}`,
      ];
      // Les exécutions précédentes sur la même base ont laissé leurs événements « N-… » : sans ce ménage, ils
      // finissent par occuper les 5 places du bloc et le test échoue au bout de quelques passages.
      await prisma.newsEvent.deleteMany({ where: { title: { startsWith: 'N-' } } });
      await send(editor1, 'post', '/news/events', { title: far, date: day(400) }).expect(201);
      await send(editor1, 'post', '/news/events', {
        title: near,
        date: day(1),
        time: '09:00',
        location: 'Salle A',
      }).expect(201);
      await send(editor1, 'post', '/news/events', { title: past, date: day(-2) }).expect(201);
      const events = block(await home(agent), 'news.agenda')!.data as {
        title: string;
        date: string;
      }[];
      expect(events.length).toBeLessThanOrEqual(5);
      expect(events.map((e) => e.title)).not.toContain(past);
      const dates = events.map((e) => e.date);
      expect(dates).toEqual([...dates].sort());
      expect(events.find((e) => e.title === near)).toMatchObject({
        date: day(1),
        time: '09:00',
        location: 'Salle A',
      });
    });

    it('un module désactivé retire ses blocs de l’accueil, et les retrouve à la réactivation (EF-14)', async () => {
      await send(admin, 'patch', '/admin/modules/news', { enabled: false }).expect(200);
      try {
        const h = await home(agent);
        expect(h.blocks.filter((b) => b.module === 'news')).toEqual([]);
        expect(h.quickLinks.map((l) => l.id)).not.toContain('news');
      } finally {
        await send(admin, 'patch', '/admin/modules/news', { enabled: true }).expect(200);
      }
      expect(block(await home(agent), 'news.recent-news')).toBeTruthy();
    });

    it('la panne d’un bloc ne casse pas la page : il est marqué en erreur, les autres s’affichent', async () => {
      const h = await home(agent);
      expect(block(h, 'zz-fragile.broken')).toMatchObject({ error: true, title: 'Bloc cassé' });
      expect(block(h, 'zz-fragile.broken')).not.toHaveProperty('data');
      expect(block(h, 'news.recent-news')).toHaveProperty('data');
    });

    it('un bloc déclaré dont le module ne fournit pas de données n’est pas affiché', async () => {
      const registered = app.get(HomeBlockRegistry);
      expect(registered.has('news', 'pinned')).toBe(true);
      expect(registered.has('news', 'inexistant')).toBe(false);
      expect(registered.has('documents', 'recent-documents')).toBe(true); // fourni par Partage de données depuis la phase 3
    });
  });

  it('le module Accueil est du noyau : on ne peut pas le désactiver', async () => {
    await send(admin, 'patch', '/admin/modules/home', { enabled: false }).expect(409);
  });
});
