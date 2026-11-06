import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';
import { createPrismaClient, type PrismaClient } from '../database/prisma-client.js';
import { seedCore } from '../database/seed-core.js';
import { JobQueue } from '../jobs/job-queue.service.js';
import { manifestSchema } from '../modules/manifest.js';
import { NotificationService } from './notification.service.js';

/** Module fictif : seul son manifeste compte, il déclare un type de notification. */
const fake = {
  manifest: manifestSchema.parse({
    id: 'zz-notify',
    name: 'Module de test',
    version: '1.0.0',
    minCoreVersion: '1.0.0',
    route: '/zz-notify',
    row: 'complementary',
    order: 99,
    notificationTypes: [{ type: 'zz-notify.ping', label: 'Ping de test' }],
  }),
  dir: '',
};
const TYPE = 'zz-notify.ping';

describe.skipIf(!TEST_DATABASE_URL)('notifications (EF-05)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let notifications: NotificationService;
  let jobs: JobQueue;

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp([fake]);
    notifications = app.get(NotificationService);
    jobs = app.get(JobQueue);
    await prisma.job.deleteMany({});
  });
  afterAll(async () => {
    await prisma.module.deleteMany({ where: { code: 'zz-notify' } });
    await prisma.setting.deleteMany({ where: { key: 'modules.zz-notify.permissions' } });
    await prisma.job.deleteMany({ where: { type: 'core.notifications.fanout' } });
    await app.close();
    await prisma.$disconnect();
  });

  const count = (userId: string, where: object = {}) =>
    prisma.notification.count({ where: { userId, ...where } });

  describe('émission', () => {
    it('refuse un type de notification que aucun manifeste ne déclare', async () => {
      const u = await createUser(prisma);
      await expect(
        notifications.notifyUsers('zz-notify.inconnu', [u.id], { content: 'x' }),
      ).rejects.toThrow(/non déclaré/);
      await expect(
        notifications.broadcast('news.published', { kind: 'all' }, { content: 'x' }),
      ).rejects.toThrow(/non déclaré/);
    });

    it('notifyUsers écrit tout de suite, pour les comptes actifs seulement, sans l’auteur', async () => {
      const [a, b, author] = [
        await createUser(prisma),
        await createUser(prisma),
        await createUser(prisma),
      ];
      const inactive = await createUser(prisma);
      await prisma.user.update({ where: { id: inactive.id }, data: { active: false } });
      const written = await notifications.notifyUsers(
        TYPE,
        [a.id, b.id, author.id, inactive.id, a.id],
        {
          content: 'Bonjour',
          link: '/actualites/1',
          exceptUserId: author.id,
        },
      );
      expect(written).toBe(2);
      expect(await prisma.notification.findFirstOrThrow({ where: { userId: a.id } })).toMatchObject(
        { type: TYPE, content: 'Bonjour', link: '/actualites/1', readAt: null },
      );
      expect(await count(author.id)).toBe(0);
      expect(await count(inactive.id)).toBe(0);
    });

    it('broadcast passe par la file : rien n’est écrit avant l’exécution, puis chaque compte actif reçoit une ligne', async () => {
      const [a, b] = [await createUser(prisma), await createUser(prisma)];
      const inactive = await createUser(prisma);
      await prisma.user.update({ where: { id: inactive.id }, data: { active: false } });

      await notifications.broadcast(TYPE, { kind: 'all' }, { content: 'Annonce pour tous' });
      expect(await count(a.id)).toBe(0);
      expect(
        await prisma.job.count({ where: { type: 'core.notifications.fanout', status: 'pending' } }),
      ).toBeGreaterThan(0);

      await jobs.drain();
      expect(await count(a.id, { content: 'Annonce pour tous' })).toBe(1);
      expect(await count(b.id, { content: 'Annonce pour tous' })).toBe(1);
      expect(await count(inactive.id)).toBe(0);
    });

    it('diffuse à plus de 500 destinataires par lots, sans doublon', async () => {
      const prefix = `Z-${randomUUID().slice(0, 8)}`;
      const hash = (await createUser(prisma)).passwordHash;
      await prisma.user.createMany({
        data: Array.from({ length: 1100 }, (_, i) => ({
          employeeNumber: `${prefix}-${i}`,
          firstName: 'Lot',
          lastName: 'TEST',
          email: `${prefix}-${i}@example.test`.toLowerCase(),
          passwordHash: hash,
        })),
      });
      try {
        const content = `Lot ${prefix}`;
        await notifications.broadcast(TYPE, { kind: 'all' }, { content });
        await jobs.drain();
        const recipients = await prisma.notification.findMany({
          where: { content },
          select: { userId: true },
        });
        expect(recipients.length).toBe(await prisma.user.count({ where: { active: true } }));
        expect(new Set(recipients.map((r) => r.userId)).size).toBe(recipients.length);
        expect(recipients.length).toBeGreaterThan(1100);
      } finally {
        await prisma.user.deleteMany({ where: { employeeNumber: { startsWith: prefix } } });
      }
    });

    it('cible les détenteurs d’une permission (les éditeurs, par exemple), pas les autres', async () => {
      const [admin1, admin2, agent] = [
        await createUser(prisma, ['agent', 'admin']),
        await createUser(prisma, ['admin']),
        await createUser(prisma, ['agent']),
      ];
      await notifications.broadcast(
        TYPE,
        { kind: 'permission', permission: 'core.audit.read' },
        { content: 'Pour les administrateurs' },
      );
      await jobs.drain();
      expect(await count(admin1.id, { content: 'Pour les administrateurs' })).toBe(1);
      expect(await count(admin2.id, { content: 'Pour les administrateurs' })).toBe(1);
      expect(await count(agent.id, { content: 'Pour les administrateurs' })).toBe(0);
    });

    it('exclut l’auteur de la diffusion', async () => {
      const [author, other] = [await createUser(prisma), await createUser(prisma)];
      await notifications.broadcast(
        TYPE,
        { kind: 'users', userIds: [author.id, other.id] },
        { content: 'Sauf moi', exceptUserId: author.id },
      );
      await jobs.drain();
      expect(await count(author.id)).toBe(0);
      expect(await count(other.id)).toBe(1);
    });
  });

  describe('cloche (routes)', () => {
    const seed = async (userId: string, n: number, prefix = 'N') => {
      for (let i = 0; i < n; i++) {
        await prisma.notification.create({
          data: {
            userId,
            type: TYPE,
            content: `${prefix}${i}`,
            createdAt: new Date(Date.now() - (n - i) * 1000),
          },
        });
      }
    };

    it('exige une session', async () => {
      await request(app.getHttpServer()).get('/api/notifications').expect(401);
    });

    it('liste les notifications de l’utilisateur, plus récentes d’abord, avec le compteur de non-lues', async () => {
      const u = await createUser(prisma);
      await seed(u.id, 3);
      const { agent } = await loginAs(app, u);
      const res = await agent.get('/api/notifications').expect(200);
      expect(res.body).toMatchObject({ total: 3, unread: 3, page: 1, pageSize: 20 });
      expect(res.body.items.map((n: { content: string }) => n.content)).toEqual(['N2', 'N1', 'N0']);
      expect(res.body.items[0]).toMatchObject({ type: TYPE, read: false, link: null });
    });

    it('chaque utilisateur ne voit que les siennes', async () => {
      const [a, b] = [await createUser(prisma), await createUser(prisma)];
      await seed(a.id, 2, 'A');
      await seed(b.id, 1, 'B');
      const res = await (await loginAs(app, b)).agent.get('/api/notifications').expect(200);
      expect(res.body.items.map((n: { content: string }) => n.content)).toEqual(['B0']);
    });

    it('marque comme lue (idempotent), filtre les non-lues, et ne touche pas aux notifications d’un autre', async () => {
      const [a, b] = [await createUser(prisma), await createUser(prisma)];
      await seed(a.id, 2);
      await seed(b.id, 1);
      const sa = await loginAs(app, a);
      const first = (await sa.agent.get('/api/notifications').expect(200)).body.items[0] as {
        id: string;
      };

      await sa.agent
        .post(`/api/notifications/${first.id}/read`)
        .set('X-CSRF-Token', sa.csrf)
        .expect(204);
      await sa.agent
        .post(`/api/notifications/${first.id}/read`)
        .set('X-CSRF-Token', sa.csrf)
        .expect(204);
      const after = await sa.agent.get('/api/notifications').expect(200);
      expect(after.body.unread).toBe(1);
      expect(after.body.items.find((n: { id: string }) => n.id === first.id).read).toBe(true);
      expect(
        (await sa.agent.get('/api/notifications').query({ unread: 'true' }).expect(200)).body.items,
      ).toHaveLength(1);

      const foreign = (await prisma.notification.findFirstOrThrow({ where: { userId: b.id } })).id;
      await sa.agent
        .post(`/api/notifications/${foreign}/read`)
        .set('X-CSRF-Token', sa.csrf)
        .expect(404);
      expect(
        (await prisma.notification.findUniqueOrThrow({ where: { id: foreign } })).readAt,
      ).toBeNull();
      await sa.agent
        .post(`/api/notifications/${randomUUID()}/read`)
        .set('X-CSRF-Token', sa.csrf)
        .expect(404);
      await sa.agent
        .post('/api/notifications/pas-un-uuid/read')
        .set('X-CSRF-Token', sa.csrf)
        .expect(400);
    });

    it('marque tout comme lu, sans toucher aux autres utilisateurs', async () => {
      const [a, b] = [await createUser(prisma), await createUser(prisma)];
      await seed(a.id, 3);
      await seed(b.id, 2);
      const sa = await loginAs(app, a);
      await sa.agent.post('/api/notifications/read-all').set('X-CSRF-Token', sa.csrf).expect(204);
      expect((await sa.agent.get('/api/notifications').expect(200)).body.unread).toBe(0);
      expect(await count(b.id, { readAt: null })).toBe(2);
    });

    it('exige le jeton CSRF pour marquer comme lu', async () => {
      const u = await createUser(prisma);
      await seed(u.id, 1);
      const { agent } = await loginAs(app, u);
      await agent.post('/api/notifications/read-all').expect(403);
    });

    it('pagine (50 au plus par page)', async () => {
      const u = await createUser(prisma);
      await seed(u.id, 5);
      const { agent } = await loginAs(app, u);
      const page2 = await agent
        .get('/api/notifications')
        .query({ pageSize: 2, page: 2 })
        .expect(200);
      expect(page2.body.items.map((n: { content: string }) => n.content)).toEqual(['N2', 'N1']);
      expect(page2.body.total).toBe(5);
      await agent.get('/api/notifications').query({ pageSize: 51 }).expect(400);
      await agent.get('/api/notifications').query({ page: 0 }).expect(400);
    });
  });

  describe('manifeste', () => {
    it('refuse un type de notification qui ne porte pas le préfixe du module', () => {
      const bad = manifestSchema.safeParse({
        ...fake.manifest,
        notificationTypes: [{ type: 'news.published', label: 'x' }],
      });
      expect(bad.success).toBe(false);
    });

    it('accepte des blocs d’accueil (EF-14)', () => {
      const ok = manifestSchema.safeParse({
        ...fake.manifest,
        homeBlocks: [{ id: 'recent', title: 'Récents', order: 10, column: 'main' }],
      });
      expect(ok.success).toBe(true);
      const bad = manifestSchema.safeParse({
        ...fake.manifest,
        homeBlocks: [{ id: 'recent', title: 'Récents', order: 10, column: 'bas' }],
      });
      expect(bad.success).toBe(false);
    });
  });
});
