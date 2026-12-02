import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../core/database/prisma-client.js';
import { seedCore } from '../../core/database/seed-core.js';
import { JobQueue } from '../../core/jobs/job-queue.service.js';
import { discoverModules } from '../../core/modules/discovery.js';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';
import { NewsService } from './news.service.js';

type Session = Awaited<ReturnType<typeof loginAs>> & { id: string };

describe.skipIf(!TEST_DATABASE_URL)('module Actualités (EF-05, EF-13, EF-20 à EF-25)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let news: NewsService;
  let jobs: JobQueue;
  let admin: Session,
    author: Session,
    other: Session,
    editor1: Session,
    editor2: Session,
    agent: Session;
  let cats: Record<string, string>;

  const session = async (roles: string[]): Promise<Session> => {
    const user = await createUser(prisma, roles);
    return { ...(await loginAs(app, user)), id: user.id };
  };
  const tag = () => `T-${randomUUID().slice(0, 8)}`;
  const send = (s: Session, method: 'post' | 'patch' | 'delete', path: string, body?: object) => {
    const r = s.agent[method](`/api${path}`).set('X-CSRF-Token', s.csrf);
    return body === undefined ? r : r.send(body);
  };
  const create = async (s: Session, extra: Record<string, unknown> = {}) =>
    (
      await send(s, 'post', '/news', {
        title: tag(),
        body: '<p>Texte de la publication.</p>',
        categoryId: cats['Informatique'],
        ...extra,
      }).expect(201)
    ).body;
  const submitted = async (s: Session, extra: Record<string, unknown> = {}) => {
    const post = await create(s, extra);
    await send(s, 'post', `/news/${post.id}/submit`).expect(200);
    return post;
  };
  const published = async (
    by: Session,
    writer: Session,
    body: object = {},
    extra: Record<string, unknown> = {},
  ) => {
    const post = await submitted(writer, extra);
    return (await send(by, 'post', `/news/${post.id}/publish`, body).expect(200)).body;
  };
  const publicIds = async (s: Session, query = '') =>
    (
      (await s.agent.get(`/api/news?pageSize=50${query}`).expect(200)).body.items as {
        id: string;
      }[]
    ).map((i) => i.id);
  const drain = () => jobs.drain();
  const notificationsOf = (userId: string, contains: string, type?: string) =>
    prisma.notification.findMany({
      where: { userId, content: { contains }, ...(type ? { type } : {}) },
    });

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules());
    news = app.get(NewsService);
    jobs = app.get(JobQueue);
    [admin, author, other, editor1, editor2, agent] = await Promise.all([
      session(['agent', 'admin']),
      session(['agent', 'contributor']),
      session(['agent', 'contributor']),
      session(['agent', 'editor']),
      session(['agent', 'editor']),
      session(['agent']),
    ]);
    cats = Object.fromEntries(
      (
        (await admin.agent.get('/api/news/categories').expect(200)).body.items as {
          id: string;
          name: string;
        }[]
      ).map((c) => [c.name, c.id]),
    );
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('accès par rôle (ES-03)', () => {
    it('sans connexion : lit ce qui est publié, rien d’autre (AD-11)', async () => {
      const anon = request(app.getHttpServer());
      await anon.get('/api/news').expect(200);
      await anon.get('/api/news/categories').expect(200);
      await anon.get('/api/news/events').expect(200);
      await anon.get('/api/news/mine').expect(401);
      await anon.get('/api/news/moderation').expect(401);
      await anon.post('/api/news').send({ title: 'x' }).expect(401);
      const pub = await published(editor2, author);
      const read = await anon.get(`/api/news/${pub.id}`).expect(200);
      expect(Object.values(read.body.abilities).every((v) => v === false)).toBe(true);
      const draft = await submitted(author);
      await anon.get(`/api/news/${draft.id}`).expect(404);
    });

    it('un agent lit mais n’écrit pas', async () => {
      await agent.agent.get('/api/news').expect(200);
      await agent.agent.get('/api/news/categories').expect(200);
      await agent.agent.get('/api/news/mine').expect(403);
      await agent.agent.get('/api/news/moderation').expect(403);
      await send(agent, 'post', '/news', {
        title: 'Essai interdit',
        body: '<p>x</p>',
        categoryId: cats['Informatique'],
      }).expect(403);
      await send(agent, 'post', '/news/categories', { name: 'Interdite' }).expect(403);
      await send(agent, 'post', '/news/events', { title: 'Interdit', date: '2030-01-01' }).expect(
        403,
      );
    });

    it('un contributeur rédige mais ne valide pas ; la file de modération est réservée aux éditeurs', async () => {
      await author.agent.get('/api/news/mine').expect(200);
      await author.agent.get('/api/news/moderation').expect(403);
      const post = await submitted(author);
      await send(author, 'post', `/news/${post.id}/publish`).expect(403);
      await editor1.agent.get('/api/news/moderation').expect(200);
    });

    it('les modifications exigent le jeton CSRF', async () => {
      await author.agent
        .post('/api/news')
        .send({ title: 'Sans jeton', body: '<p>x</p>', categoryId: cats['Informatique'] })
        .expect(403);
    });
  });

  describe('catégories (EF-20)', () => {
    it('les catégories du cahier des charges existent, « Notes de service » est numérotée', async () => {
      expect(Object.keys(cats)).toEqual(
        expect.arrayContaining([
          'Notes de service',
          'Ressources humaines',
          'Informatique',
          'Événements',
          'Marchés et achats',
        ]),
      );
      const res = await admin.agent.get('/api/news/categories').expect(200);
      expect(
        res.body.items.find((c: { name: string }) => c.name === 'Notes de service').numbered,
      ).toBe(true);
      expect(res.body.items.find((c: { name: string }) => c.name === 'Informatique').numbered).toBe(
        false,
      );
    });

    it('l’administrateur crée, renomme et supprime une catégorie ; les doublons et les catégories utilisées sont refusés', async () => {
      const name = `Cat-${tag()}`;
      const created = (
        await send(admin, 'post', '/news/categories', { name, sortOrder: 500 }).expect(201)
      ).body;
      await send(admin, 'post', '/news/categories', { name }).expect(409);
      await send(admin, 'patch', `/news/categories/${created.id}`, { name: `${name}-bis` }).expect(
        200,
      );

      const post = await create(author, { categoryId: created.id });
      await send(admin, 'delete', `/news/categories/${created.id}`).expect(409);
      await send(author, 'delete', `/news/${post.id}`).expect(204);
      await send(admin, 'delete', `/news/categories/${created.id}`).expect(204);
      await send(admin, 'delete', `/news/categories/${randomUUID()}`).expect(404);
      const actions = (
        await prisma.auditLog.findMany({
          where: { objectId: created.id },
          orderBy: { occurredAt: 'asc' },
        })
      ).map((a) => a.action);
      expect(actions).toEqual([
        'news.category_created',
        'news.category_updated',
        'news.category_deleted',
      ]);
    });

    it('un éditeur ne gère pas les catégories', async () => {
      await send(editor1, 'post', '/news/categories', { name: 'Refusée' }).expect(403);
    });
  });

  describe('rédaction et assainissement (ES-04)', () => {
    it('crée un brouillon au nom de l’auteur', async () => {
      const post = await create(author);
      expect(post).toMatchObject({
        status: 'draft',
        category: { name: 'Informatique' },
        pinned: false,
        version: 1,
        reference: null,
      });
      expect(post.author.id).toBe(author.id);
      expect(post.abilities).toMatchObject({
        edit: true,
        submit: true,
        delete: true,
        publish: false,
      });
    });

    it('assainit le texte riche avant l’enregistrement et à l’affichage', async () => {
      const evil =
        '<p onclick="alert(1)">Bonjour <strong>tous</strong></p><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">piège</a><a href="https://exemple.sn">sûr</a>';
      const post = await create(author, { body: evil });
      expect(post.body).not.toMatch(/script|onclick|onerror|<img|javascript:/i);
      expect(post.body).toContain('<strong>tous</strong>');
      expect(post.body).toContain('href="https://exemple.sn" rel="noopener noreferrer"');
      expect(
        (await prisma.newsPost.findUniqueOrThrow({ where: { id: post.id } })).body,
      ).not.toMatch(/script|onclick|onerror|<img|javascript:/i);

      // Même un texte dangereux déjà en base n'est jamais servi tel quel.
      await prisma.newsPost.update({ where: { id: post.id }, data: { body: evil } });
      const read = await author.agent.get(`/api/news/${post.id}`).expect(200);
      expect(read.body.body).not.toMatch(/script|onclick|onerror|<img|javascript:/i);
    });

    it('valide les entrées : titre, texte vide, catégorie, date de fin passée, champ inconnu', async () => {
      const body = {
        title: 'Un titre valide',
        body: '<p>Texte</p>',
        categoryId: cats['Informatique'],
      };
      const post = (extra: object) => send(author, 'post', '/news', { ...body, ...extra });
      expect((await post({ title: 'ab' })).status).toBe(400);
      const empty = await post({ body: '<script>alert(1)</script>' });
      expect(empty.status).toBe(400);
      expect(empty.body.errors[0]).toMatchObject({ field: 'body' });
      expect((await post({ categoryId: randomUUID() })).status).toBe(400);
      expect((await post({ expiresAt: '2020-01-01T00:00:00Z' })).status).toBe(400);
      expect((await post({ status: 'published' })).status).toBe(400);
      expect((await post({ pinned: true })).status).toBe(400);
    });

    it('un brouillon n’est visible que de son auteur et des éditeurs', async () => {
      const post = await create(author);
      await author.agent.get(`/api/news/${post.id}`).expect(200);
      await editor1.agent.get(`/api/news/${post.id}`).expect(200);
      await agent.agent.get(`/api/news/${post.id}`).expect(404);
      await other.agent.get(`/api/news/${post.id}`).expect(404);
      expect(await publicIds(agent)).not.toContain(post.id);
    });

    it('l’auteur modifie son brouillon, pas celui d’un autre contributeur', async () => {
      const post = await create(author);
      const res = await send(author, 'patch', `/news/${post.id}`, {
        title: 'Titre corrigé',
        body: '<h2>Nouveau</h2>',
      }).expect(200);
      expect(res.body).toMatchObject({ title: 'Titre corrigé' });
      await send(other, 'patch', `/news/${post.id}`, { title: 'Piraté' }).expect(404);
      await send(agent, 'patch', `/news/${post.id}`, { title: 'Piraté' }).expect(404);
      await send(author, 'patch', `/news/${post.id}`, {}).expect(400);
    });
  });

  describe('circuit de validation (EF-23)', () => {
    it('soumission : l’éditeur est notifié, pas l’auteur ni les autres agents', async () => {
      const post = await create(author);
      await send(author, 'post', `/news/${post.id}/submit`).expect(200);
      await drain();
      expect(await notificationsOf(editor1.id, post.title, 'news.submitted')).toHaveLength(1);
      expect(await notificationsOf(editor2.id, post.title, 'news.submitted')).toHaveLength(1);
      expect(await notificationsOf(author.id, post.title, 'news.submitted')).toHaveLength(0);
      expect(await notificationsOf(agent.id, post.title, 'news.submitted')).toHaveLength(0);
      const n = (await notificationsOf(editor1.id, post.title, 'news.submitted'))[0]!;
      expect(n).toMatchObject({ type: 'news.submitted', link: `/actualites/${post.id}` });
      expect(n.content).toContain('soumise à validation');
    });

    it('apparaît dans la file de modération, la plus ancienne d’abord', async () => {
      const post = await submitted(author);
      const queue = (await editor1.agent.get('/api/news/moderation?pageSize=50').expect(200)).body
        .items as { id: string; status: string }[];
      expect(queue.find((p) => p.id === post.id)?.status).toBe('submitted');
      expect(queue.every((p) => p.status === 'submitted')).toBe(true);
    });

    it('quatre yeux : un éditeur ne publie ni ne refuse sa propre publication', async () => {
      const post = await submitted(editor1);
      const res = await send(editor1, 'post', `/news/${post.id}/publish`).expect(403);
      expect(res.body.message).toMatch(/propre publication/);
      await send(editor1, 'post', `/news/${post.id}/reject`, {
        reason: 'Refus de ma propre publication',
      }).expect(403);
      await send(editor2, 'post', `/news/${post.id}/publish`).expect(200);
    });

    it('un éditeur différent publie : publiée, visible de tous, éditeur enregistré', async () => {
      const post = await published(editor2, author);
      expect(post).toMatchObject({ status: 'published', scheduled: false });
      expect(await publicIds(agent)).toContain(post.id);
      const row = await prisma.newsPost.findUniqueOrThrow({ where: { id: post.id } });
      expect(row.reviewedById).toBe(editor2.id);
      expect(row.publishAt).toBeInstanceOf(Date);
      await agent.agent.get(`/api/news/${post.id}`).expect(200);
    });

    it('refus : motif obligatoire, auteur notifié avec le motif, texte corrigé puis soumis de nouveau', async () => {
      const post = await submitted(author);
      await send(editor1, 'post', `/news/${post.id}/reject`, {}).expect(400);
      await send(editor1, 'post', `/news/${post.id}/reject`, { reason: 'x' }).expect(400);
      const rejected = (
        await send(editor1, 'post', `/news/${post.id}/reject`, {
          reason: 'Le texte doit citer la note de référence.',
        }).expect(200)
      ).body;
      expect(rejected).toMatchObject({
        status: 'rejected',
        rejectionReason: 'Le texte doit citer la note de référence.',
      });
      expect(await publicIds(agent)).not.toContain(post.id);

      const mail = (await notificationsOf(author.id, post.title, 'news.rejected'))[0]!;
      expect(mail).toMatchObject({ type: 'news.rejected', link: `/actualites/${post.id}` });
      expect(mail.content).toContain('Le texte doit citer la note de référence.');

      const fixed = (
        await send(author, 'patch', `/news/${post.id}`, {
          body: '<p>Texte corrigé, avec la note de référence.</p>',
        }).expect(200)
      ).body;
      expect(fixed.status).toBe('draft');
      await send(author, 'post', `/news/${post.id}/submit`).expect(200);
      expect(
        (await send(editor2, 'post', `/news/${post.id}/publish`).expect(200)).body.status,
      ).toBe('published');
    });

    it('l’auteur retire sa soumission ; personne d’autre ne le peut', async () => {
      const post = await submitted(author);
      await send(other, 'post', `/news/${post.id}/withdraw`).expect(404); // invisible pour lui : on ne révèle pas son existence
      expect(
        (await send(author, 'post', `/news/${post.id}/withdraw`).expect(200)).body.status,
      ).toBe('draft');
      await send(author, 'post', `/news/${post.id}/withdraw`).expect(409);
    });

    it('refuse les actions incompatibles avec l’état (409)', async () => {
      const draft = await create(author);
      await send(editor1, 'post', `/news/${draft.id}/publish`).expect(409);
      await send(editor1, 'post', `/news/${draft.id}/archive`).expect(409);
      await send(editor1, 'post', `/news/${draft.id}/pin`, { pinned: true }).expect(409);
      const live = await published(editor1, author);
      await send(author, 'post', `/news/${live.id}/submit`).expect(409);
      await send(editor2, 'post', `/news/${live.id}/publish`).expect(409);
      // L'auteur a le droit d'écrire, mais plus d'agir sur une publication publiée : état incompatible.
      await send(author, 'patch', `/news/${live.id}`, {
        title: 'Modifié après publication',
      }).expect(409);
    });

    it('deux éditeurs qui valident en même temps ne publient qu’une fois', async () => {
      const post = await submitted(author);
      const results = await Promise.all([
        send(editor1, 'post', `/news/${post.id}/publish`),
        send(editor2, 'post', `/news/${post.id}/publish`),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    });

    it('l’auteur peut supprimer un brouillon ou un texte refusé, jamais une publication ; un gestionnaire supprime celui d’autrui', async () => {
      const draft = await create(author);
      await send(other, 'delete', `/news/${draft.id}`).expect(404);
      await send(author, 'delete', `/news/${draft.id}`).expect(204);
      await author.agent.get(`/api/news/${draft.id}`).expect(404);

      const mine = await create(author);
      await send(admin, 'delete', `/news/${mine.id}`).expect(204);
      const live = await published(editor1, author);
      await send(author, 'delete', `/news/${live.id}`).expect(409);
    });
  });

  describe('notification « nouvelle annonce » (EF-05)', () => {
    it('est diffusée à tous les comptes actifs, sauf l’éditeur qui publie, une seule fois', async () => {
      const post = await published(editor2, author);
      expect(await notificationsOf(agent.id, post.title, 'news.published')).toHaveLength(0); // rien tant que la file n'a pas tourné
      await drain();
      for (const who of [agent, author, other, editor1, admin]) {
        const got = await notificationsOf(who.id, post.title, 'news.published');
        expect(got, who.id).toHaveLength(1);
        expect(got[0]).toMatchObject({ type: 'news.published', link: `/actualites/${post.id}` });
        expect(got[0]!.content).toContain('Nouvelle annonce');
      }
      expect(await notificationsOf(editor2.id, post.title, 'news.published')).toHaveLength(0);

      expect(await news.releaseDue()).toBe(0); // idempotent
      await drain();
      expect(await notificationsOf(agent.id, post.title, 'news.published')).toHaveLength(1);
    });
  });

  describe('publication différée (EF-22)', () => {
    it('reste invisible et sans notification jusqu’à la date, puis apparaît', async () => {
      const when = new Date(Date.now() + 3_600_000);
      const post = await published(editor1, author, { publishAt: when.toISOString() });
      expect(post).toMatchObject({ status: 'published', scheduled: true });
      expect(await publicIds(agent)).not.toContain(post.id);
      await agent.agent.get(`/api/news/${post.id}`).expect(404);
      await editor1.agent.get(`/api/news/${post.id}`).expect(200); // l'éditeur voit ce qui est programmé

      await news.releaseDue();
      await drain();
      expect(await notificationsOf(agent.id, post.title, 'news.published')).toHaveLength(0);

      await prisma.newsPost.update({
        where: { id: post.id },
        data: { publishAt: new Date(Date.now() - 1000) },
      });
      expect(await publicIds(agent)).toContain(post.id);
      await news.releaseDue();
      await drain();
      expect(await notificationsOf(agent.id, post.title, 'news.published')).toHaveLength(1);
    });

    it('une date de fin antérieure à la publication est refusée', async () => {
      const post = await submitted(author);
      const res = await send(editor1, 'post', `/news/${post.id}/publish`, {
        publishAt: new Date(Date.now() + 7_200_000).toISOString(),
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      });
      expect(res.status).toBe(400);
      expect(res.body.errors[0].field).toBe('expiresAt');
    });
  });

  describe('archivage automatique (EF-25)', () => {
    it('une annonce expirée disparaît de la liste et passe à « archivée » par la tâche de fond, avec trace', async () => {
      const post = await published(editor1, author, {
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      });
      expect(await publicIds(agent)).toContain(post.id);

      await prisma.newsPost.update({
        where: { id: post.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      expect(await publicIds(agent)).not.toContain(post.id); // invisible dès l'échéance, sans attendre la tâche
      expect(await news.archiveExpired()).toBeGreaterThanOrEqual(1);
      expect((await prisma.newsPost.findUniqueOrThrow({ where: { id: post.id } })).status).toBe(
        'archived',
      );
      const trace = await prisma.auditLog.findFirst({
        where: { objectId: post.id, action: 'news.archived' },
      });
      expect(trace).toMatchObject({ userId: null, details: { reason: 'expired' } });
      await agent.agent.get(`/api/news/${post.id}`).expect(404);
    });

    it('la restauration exige une date de fin future', async () => {
      const post = await published(editor1, author, {
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      });
      await prisma.newsPost.update({
        where: { id: post.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await news.archiveExpired();
      await send(editor2, 'post', `/news/${post.id}/restore`, {}).expect(400);
      const restored = (
        await send(editor2, 'post', `/news/${post.id}/restore`, {
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        }).expect(200)
      ).body;
      expect(restored.status).toBe('published');
      expect(await publicIds(agent)).toContain(post.id);
    });

    it('archive et restaure à la main ; l’archive n’est pas modifiable', async () => {
      const post = await published(editor1, author);
      expect(
        (await send(editor2, 'post', `/news/${post.id}/archive`).expect(200)).body.status,
      ).toBe('archived');
      expect(await publicIds(agent)).not.toContain(post.id);
      await send(editor2, 'patch', `/news/${post.id}`, { title: 'Modifié' }).expect(409);
      expect(
        (await send(editor2, 'post', `/news/${post.id}/restore`, {}).expect(200)).body.status,
      ).toBe('published');
      await send(author, 'post', `/news/${post.id}/archive`).expect(403);
    });
  });

  describe('annonce épinglée (EF-10)', () => {
    it('une seule annonce à la une ; l’archivage ou le désépinglage la retire', async () => {
      const [a, b] = [await published(editor1, author), await published(editor1, author)];
      await send(editor2, 'post', `/news/${a.id}/pin`, { pinned: true }).expect(200);
      expect((await news.pinned())?.id).toBe(a.id);
      await send(editor2, 'post', `/news/${b.id}/pin`, { pinned: true }).expect(200);
      expect((await news.pinned())?.id).toBe(b.id);
      expect((await prisma.newsPost.findUniqueOrThrow({ where: { id: a.id } })).pinned).toBe(false);

      await send(editor2, 'post', `/news/${b.id}/archive`).expect(200);
      expect(await news.pinned()).toBeNull();
      await send(author, 'post', `/news/${a.id}/pin`, { pinned: true }).expect(403);
    });

    it('peut être épinglée dès la publication', async () => {
      const post = await published(editor2, author, { pinned: true });
      expect(post.pinned).toBe(true);
      expect((await news.pinned())?.id).toBe(post.id);
    });
  });

  describe('notes de service numérotées et versionnées (EF-24)', () => {
    const note = (writer: Session) => submitted(writer, { categoryId: cats['Notes de service'] });

    it('reçoivent un numéro par année, consécutif, au moment de la publication ; les autres catégories non', async () => {
      const first = (
        await send(editor1, 'post', `/news/${(await note(author)).id}/publish`).expect(200)
      ).body;
      const second = (
        await send(editor1, 'post', `/news/${(await note(other)).id}/publish`).expect(200)
      ).body;
      const year = new Date().getUTCFullYear();
      const num = (r: string) => Number(/N° (\d+)\//.exec(r)![1]);
      expect(first.reference).toMatch(new RegExp(`^N° \\d+/${year}$`));
      expect(num(second.reference)).toBe(num(first.reference) + 1);
      expect((await published(editor1, author)).reference).toBeNull();

      const draft = await note(author);
      expect(
        (await author.agent.get(`/api/news/${draft.id}`).expect(200)).body.reference,
      ).toBeNull(); // pas encore de numéro
    });

    it('des publications simultanées reçoivent des numéros distincts, sans doublon ni trou', async () => {
      const posts = await Promise.all([note(author), note(other), note(author), note(other)]);
      const results = await Promise.all(
        posts.map((p, i) => send(i % 2 ? editor1 : editor2, 'post', `/news/${p.id}/publish`)),
      );
      expect(results.every((r) => r.status === 200)).toBe(true);
      const numbers = results
        .map((r) => Number(/N° (\d+)\//.exec(r.body.reference)![1]))
        .sort((a, b) => a - b);
      expect(new Set(numbers).size).toBe(4);
      expect(numbers[3]! - numbers[0]!).toBe(3);
    });

    it('une note publiée n’est plus modifiable ; la correction crée une nouvelle version, à valider par un autre éditeur', async () => {
      const v1 = (
        await send(editor1, 'post', `/news/${(await note(author)).id}/publish`).expect(200)
      ).body;
      expect(v1.locked).toBe(true);
      await send(editor2, 'patch', `/news/${v1.id}`, { title: 'Modification directe' }).expect(409);
      await send(author, 'post', `/news/${v1.id}/correct`).expect(403);

      const v2 = (await send(editor2, 'post', `/news/${v1.id}/correct`).expect(201)).body;
      expect(v2).toMatchObject({ status: 'draft', version: 2, supersedesId: v1.id, locked: false });
      expect(v2.reference).toBe(`${v1.reference} — version 2`);
      expect(v2.author.id).toBe(editor2.id);
      await send(editor2, 'post', `/news/${v1.id}/correct`).expect(409); // une correction est déjà en cours

      await send(editor2, 'patch', `/news/${v2.id}`, {
        body: '<p>Texte corrigé de la note.</p>',
      }).expect(200);
      await send(editor2, 'post', `/news/${v2.id}/submit`).expect(200);
      await send(editor2, 'post', `/news/${v2.id}/publish`).expect(403); // pas l'auteur de la correction
      const live = (await send(editor1, 'post', `/news/${v2.id}/publish`).expect(200)).body;
      expect(live.status).toBe('published');
      expect(live.versions.map((v: { version: number }) => v.version)).toEqual([1, 2]);

      // L'ancienne version est remplacée mais reste consultable ; la liste ne montre que la nouvelle.
      const old = (await agent.agent.get(`/api/news/${v1.id}`).expect(200)).body;
      expect(old).toMatchObject({ status: 'archived', supersededById: v2.id });
      const ids = await publicIds(agent);
      expect(ids).toContain(v2.id);
      expect(ids).not.toContain(v1.id);
      await send(editor1, 'post', `/news/${v1.id}/restore`, {}).expect(409);

      await news.releaseDue();
      await drain();
      expect((await notificationsOf(agent.id, v2.title, 'news.published'))[0]!.content).toContain(
        'mise à jour',
      );
    });
  });

  describe('agenda (EF-13)', () => {
    const day = (offset: number) =>
      new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

    it('les éditeurs saisissent des événements ; tous lisent ceux à venir, les plus proches d’abord', async () => {
      const [t1, t2, t3] = [tag(), tag(), tag()];
      await send(editor1, 'post', '/news/events', {
        title: t2,
        date: day(10),
        time: '14:30',
        location: 'Salle de formation',
      }).expect(201);
      await send(editor1, 'post', '/news/events', {
        title: t1,
        date: day(3),
        time: '09:00',
      }).expect(201);
      await send(editor1, 'post', '/news/events', { title: t3, date: day(-5) }).expect(201); // passé

      const items = (await agent.agent.get('/api/news/events?limit=100').expect(200)).body
        .items as { title: string; date: string; time: string | null; location: string | null }[];
      const mine = items.filter((e) => [t1, t2, t3].includes(e.title));
      expect(mine.map((e) => e.title)).toEqual([t1, t2]);
      expect(mine[1]).toEqual(
        expect.objectContaining({ date: day(10), time: '14:30', location: 'Salle de formation' }),
      );
      expect(items.length).toBeLessThanOrEqual(100);
      expect(
        (await agent.agent.get('/api/news/events?limit=1').expect(200)).body.items,
      ).toHaveLength(1);
    });

    it('valide la date et l’heure ; modification et suppression tracées ; un contributeur ne peut pas écrire', async () => {
      await send(editor1, 'post', '/news/events', {
        title: 'Mauvaise date',
        date: '12/11/2026',
      }).expect(400);
      await send(editor1, 'post', '/news/events', {
        title: 'Mauvaise heure',
        date: day(2),
        time: '25:00',
      }).expect(400);
      await send(author, 'post', '/news/events', { title: 'Interdit', date: day(2) }).expect(403);

      const ev = (
        await send(editor1, 'post', '/news/events', { title: tag(), date: day(4) }).expect(201)
      ).body;
      expect(
        (
          await send(editor2, 'patch', `/news/events/${ev.id}`, {
            location: 'Salle B',
            time: '10:15',
          }).expect(200)
        ).body,
      ).toMatchObject({ location: 'Salle B', time: '10:15' });
      await send(editor2, 'delete', `/news/events/${ev.id}`).expect(204);
      await send(editor2, 'delete', `/news/events/${ev.id}`).expect(404);
      const actions = (
        await prisma.auditLog.findMany({
          where: { objectId: ev.id },
          orderBy: { occurredAt: 'asc' },
        })
      ).map((a) => a.action);
      expect(actions).toEqual(['news.event_created', 'news.event_updated', 'news.event_deleted']);
    });
  });

  describe('liste et lecture (EF-20, EF-21)', () => {
    it('liste les plus récentes d’abord, filtre par catégorie, pagine', async () => {
      const [a, b] = [
        await published(editor1, author, {}, { categoryId: cats['Ressources humaines'] }),
        await published(editor1, author, {}, { categoryId: cats['Ressources humaines'] }),
      ];
      const rh = (
        await agent.agent
          .get(`/api/news?category=${cats['Ressources humaines']}&pageSize=50`)
          .expect(200)
      ).body;
      const ids = rh.items.map((i: { id: string }) => i.id);
      expect(ids.indexOf(b.id)).toBeLessThan(ids.indexOf(a.id)); // la dernière publiée en premier
      expect(
        rh.items.every(
          (i: { category: { name: string } }) => i.category.name === 'Ressources humaines',
        ),
      ).toBe(true);

      const page = (await agent.agent.get('/api/news?pageSize=2&page=1').expect(200)).body;
      expect(page.items).toHaveLength(2);
      expect(page.total).toBeGreaterThan(2);
      await agent.agent.get('/api/news?pageSize=51').expect(400);
      await agent.agent.get('/api/news?category=pas-un-uuid').expect(400);
    });

    it('la page de lecture donne titre, catégorie, date, auteur, corps mis en forme, et les capacités de l’utilisateur', async () => {
      const post = await published(
        editor1,
        author,
        {},
        { body: '<h2>Titre</h2><p>Un <strong>texte</strong>.</p>' },
      );
      const read = (await agent.agent.get(`/api/news/${post.id}`).expect(200)).body;
      expect(read).toMatchObject({
        title: post.title,
        category: { name: 'Informatique' },
        status: 'published',
        locked: false,
      });
      expect(read.author).toMatchObject({ id: author.id });
      expect(read.publishedAt).toBeTruthy();
      expect(read.body).toContain('<h2>Titre</h2>');
      expect(Object.values(read.abilities).every((v) => v === false)).toBe(true); // un agent ne peut rien faire
      const asEditor = (await editor2.agent.get(`/api/news/${post.id}`).expect(200)).body;
      expect(asEditor.abilities).toMatchObject({
        archive: true,
        pin: true,
        correct: true,
        edit: true,
        publish: false,
      });
      await agent.agent.get(`/api/news/${randomUUID()}`).expect(404);
      await agent.agent.get('/api/news/pas-un-uuid').expect(400);
    });

    it('« mes publications » ne montre que celles de l’auteur, filtrables par état', async () => {
      const mine = await create(other);
      await create(author);
      const res = (await other.agent.get('/api/news/mine?pageSize=50').expect(200)).body;
      expect(res.items.every((i: { author: { id: string } }) => i.author.id === other.id)).toBe(
        true,
      );
      expect(res.items.map((i: { id: string }) => i.id)).toContain(mine.id);
      const drafts = (await other.agent.get('/api/news/mine?status=draft&pageSize=50').expect(200))
        .body.items;
      expect(drafts.every((i: { status: string }) => i.status === 'draft')).toBe(true);
    });
  });

  describe('journal d’audit (EF-06)', () => {
    it('trace chaque étape avec son auteur', async () => {
      const post = await create(author);
      await send(author, 'post', `/news/${post.id}/submit`).expect(200);
      await send(editor1, 'post', `/news/${post.id}/reject`, { reason: 'Motif de test' }).expect(
        200,
      );
      await send(author, 'patch', `/news/${post.id}`, { title: 'Titre revu' }).expect(200);
      await send(author, 'post', `/news/${post.id}/submit`).expect(200);
      await send(editor2, 'post', `/news/${post.id}/publish`, { pinned: true }).expect(200);
      const trail = await prisma.auditLog.findMany({
        where: { objectId: post.id },
        orderBy: { occurredAt: 'asc' },
      });
      expect(trail.map((t) => [t.action, t.userId])).toEqual([
        ['news.created', author.id],
        ['news.submitted', author.id],
        ['news.rejected', editor1.id],
        ['news.updated', author.id],
        ['news.submitted', author.id],
        ['news.published', editor2.id],
      ]);
      expect(trail[2]!.details).toEqual({ reason: 'Motif de test' });
      expect(trail[5]!.details).toMatchObject({ scheduled: false, pinned: true });
    });
  });

  describe('désactivation du module (EM-02)', () => {
    it('le module désactivé répond 404, y compris à un administrateur, puis revient', async () => {
      await send(admin, 'patch' as never, '/admin/modules/news', { enabled: false }).expect(200);
      try {
        await admin.agent.get('/api/news').expect(404);
        await admin.agent.get('/api/news/events').expect(404);
        await editor1.agent.get('/api/news/moderation').expect(404);
        expect(
          ((await agent.agent.get('/api/menu').expect(200)).body.items as { id: string }[]).map(
            (i) => i.id,
          ),
        ).not.toContain('news');
      } finally {
        await send(admin, 'patch' as never, '/admin/modules/news', { enabled: true }).expect(200);
      }
      await admin.agent.get('/api/news').expect(200);
    });
  });
});
