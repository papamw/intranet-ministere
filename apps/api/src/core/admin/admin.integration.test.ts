import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bootApp,
  createUser,
  loginAs,
  PASSWORD,
  TEST_DATABASE_URL,
} from '../../testing/helpers.js';
import { createPrismaClient, type PrismaClient } from '../database/prisma-client.js';
import { seedCore } from '../database/seed-core.js';
import { discoverModules } from '../modules/discovery.js';

describe.skipIf(!TEST_DATABASE_URL)(
  'administration : utilisateurs, rôles, audit (EF-06, EF-62, EF-63)',
  () => {
    let app: INestApplication;
    let prisma: PrismaClient;

    beforeAll(async () => {
      prisma = createPrismaClient(TEST_DATABASE_URL);
      await seedCore(prisma);
      app = await bootApp(await discoverModules());
    });
    afterAll(async () => {
      await app.close();
      await prisma.$disconnect();
    });

    const admin = async () => {
      const user = await createUser(prisma, ['agent', 'admin']);
      return { user, ...(await loginAs(app, user)) };
    };
    const unique = () => randomUUID();
    const newAccount = (extra: Record<string, unknown> = {}) => {
      const n = unique();
      return {
        employeeNumber: `N-${n}`,
        firstName: 'Moussa',
        lastName: 'FALL',
        email: `${n}@Example.test`,
        roles: ['agent'],
        ...extra,
      };
    };
    const auditOf = (objectId: string) =>
      prisma.auditLog.findMany({ where: { objectId }, orderBy: { occurredAt: 'asc' } });

    describe('accès', () => {
      it('exige une session, puis la permission de la route ; un agent ou un éditeur est refusé', async () => {
        await request(app.getHttpServer()).get('/api/admin/users').expect(401);
        const agent = await loginAs(app, await createUser(prisma, ['agent']));
        const editor = await loginAs(app, await createUser(prisma, ['agent', 'editor']));
        for (const who of [agent, editor]) {
          await who.agent.get('/api/admin/users').expect(403);
          await who.agent.get('/api/admin/roles').expect(403);
          await who.agent.get('/api/admin/permissions').expect(403);
          await who.agent.get('/api/admin/audit').expect(403);
          await who.agent.get('/api/admin/departments').expect(403);
          await who.agent
            .post('/api/admin/users')
            .set('X-CSRF-Token', who.csrf)
            .send(newAccount())
            .expect(403);
        }
      });

      it('les créations et modifications exigent le jeton CSRF', async () => {
        const { agent } = await admin();
        await agent.post('/api/admin/users').send(newAccount()).expect(403);
      });
    });

    describe('création d’un utilisateur', () => {
      it('génère un mot de passe provisoire montré une seule fois ; le compte doit le changer', async () => {
        const { agent, csrf, user: actor } = await admin();
        const dept = await prisma.department.findUniqueOrThrow({ where: { code: 'DR' } });
        const body = newAccount({ departmentId: dept.id, roles: ['agent', 'contributor'] });
        const res = await agent
          .post('/api/admin/users')
          .set('X-CSRF-Token', csrf)
          .send(body)
          .expect(201);

        expect(res.body.provisionalPassword).toMatch(/^[A-Za-z0-9_-]{20}$/);
        expect(res.body.user).toMatchObject({
          employeeNumber: body.employeeNumber,
          email: String(body.email).toLowerCase(),
          active: true,
          mustChangePassword: true,
          department: { code: 'DR' },
          roles: ['agent', 'contributor'],
        });
        expect(JSON.stringify(res.body.user)).not.toMatch(/passwordHash|argon2/);

        const stored = await prisma.user.findUniqueOrThrow({ where: { id: res.body.user.id } });
        expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
        expect(stored.passwordHash).not.toContain(res.body.provisionalPassword);

        // Le nouvel agent se connecte avec ce mot de passe, mais n'a accès qu'au changement de mot de passe (EF-02).
        const login = await request
          .agent(app.getHttpServer())
          .post('/api/auth/login')
          .send({ identifier: body.employeeNumber, password: res.body.provisionalPassword });
        expect(login.status).toBe(200);
        expect(login.body.mustChangePassword).toBe(true);

        const trail = await auditOf(res.body.user.id);
        expect(trail.map((a) => a.action)).toEqual(['user.created']);
        expect(trail[0]).toMatchObject({
          userId: actor.id,
          details: { roles: ['agent', 'contributor'] },
        });
        expect(JSON.stringify(trail)).not.toContain(res.body.provisionalPassword);
      });

      it('accepte un mot de passe provisoire choisi, de 12 caractères au moins', async () => {
        const { agent, csrf } = await admin();
        const ok = await agent
          .post('/api/admin/users')
          .set('X-CSRF-Token', csrf)
          .send(newAccount({ password: 'Choisi-par-la-DSSI-1' }))
          .expect(201);
        expect(ok.body.provisionalPassword).toBe('Choisi-par-la-DSSI-1');
        await agent
          .post('/api/admin/users')
          .set('X-CSRF-Token', csrf)
          .send(newAccount({ password: 'court' }))
          .expect(400);
      });

      it('valide les entrées : champs requis, courriel, rôle et direction inconnus, champ inconnu', async () => {
        const { agent, csrf } = await admin();
        const post = (body: object) =>
          agent.post('/api/admin/users').set('X-CSRF-Token', csrf).send(body);
        const missing = await post({ roles: ['agent'] });
        expect(missing.status).toBe(400);
        expect(missing.body.errors.map((e: { field: string }) => e.field).sort()).toEqual([
          'email',
          'employeeNumber',
          'firstName',
          'lastName',
        ]);
        expect((await post(newAccount({ email: 'pas-un-courriel' }))).status).toBe(400);
        expect((await post(newAccount({ roles: [] }))).status).toBe(400);
        expect((await post(newAccount({ roles: ['inexistant'] }))).status).toBe(400);
        expect((await post(newAccount({ departmentId: randomUUID() }))).status).toBe(400);
        expect((await post(newAccount({ isAdmin: true }))).status).toBe(400);
      });

      it('refuse un matricule ou un courriel déjà utilisé (409), sans tenir compte de la casse du courriel', async () => {
        const { agent, csrf } = await admin();
        const first = newAccount();
        await agent.post('/api/admin/users').set('X-CSRF-Token', csrf).send(first).expect(201);
        const sameEmail = await agent
          .post('/api/admin/users')
          .set('X-CSRF-Token', csrf)
          .send(newAccount({ email: String(first.email).toUpperCase() }));
        expect(sameEmail.status).toBe(409);
        await agent
          .post('/api/admin/users')
          .set('X-CSRF-Token', csrf)
          .send(newAccount({ employeeNumber: first.employeeNumber }))
          .expect(409);
      });
    });

    describe('consultation', () => {
      it('liste avec recherche, filtres et pagination ; ne renvoie jamais de mot de passe', async () => {
        const { agent, csrf } = await admin();
        const tag = `Zz${unique().slice(0, 8)}`;
        for (let i = 0; i < 3; i++) {
          await agent
            .post('/api/admin/users')
            .set('X-CSRF-Token', csrf)
            .send(newAccount({ lastName: `${tag}-${i}`, roles: i === 0 ? ['editor'] : ['agent'] }))
            .expect(201);
        }
        const all = await agent.get('/api/admin/users').query({ query: tag }).expect(200);
        expect(all.body).toMatchObject({ total: 3, page: 1, pageSize: 25 });
        expect(all.body.items.map((u: { lastName: string }) => u.lastName)).toEqual([
          `${tag}-0`,
          `${tag}-1`,
          `${tag}-2`,
        ]);
        expect(JSON.stringify(all.body)).not.toMatch(/passwordHash|argon2/);

        const page2 = await agent
          .get('/api/admin/users')
          .query({ query: tag, pageSize: 2, page: 2 })
          .expect(200);
        expect(page2.body.items).toHaveLength(1);
        expect(page2.body.total).toBe(3);

        const editors = await agent
          .get('/api/admin/users')
          .query({ query: tag, role: 'editor' })
          .expect(200);
        expect(editors.body.total).toBe(1);
        const inactive = await agent
          .get('/api/admin/users')
          .query({ query: tag, active: 'false' })
          .expect(200);
        expect(inactive.body.total).toBe(0);
        await agent.get('/api/admin/users').query({ pageSize: 101 }).expect(400);
      });

      it('lit un utilisateur par identifiant (404 si inconnu, 400 si l’identifiant est mal formé)', async () => {
        const { agent, csrf } = await admin();
        const created = await agent
          .post('/api/admin/users')
          .set('X-CSRF-Token', csrf)
          .send(newAccount())
          .expect(201);
        expect(
          (await agent.get(`/api/admin/users/${created.body.user.id}`).expect(200)).body.email,
        ).toBe(created.body.user.email);
        await agent.get(`/api/admin/users/${randomUUID()}`).expect(404);
        await agent.get('/api/admin/users/pas-un-uuid').expect(400);
      });

      it('liste les directions', async () => {
        const { agent } = await admin();
        const res = await agent.get('/api/admin/departments').expect(200);
        expect(res.body.items.map((d: { code: string }) => d.code)).toEqual(
          expect.arrayContaining(['CAB-SG', 'DR', 'DT', 'DAC', 'DSSI']),
        );
      });
    });

    describe('modification, désactivation, protections', () => {
      const createTarget = async (a: Awaited<ReturnType<typeof admin>>, roles = ['agent']) =>
        (
          await a.agent
            .post('/api/admin/users')
            .set('X-CSRF-Token', a.csrf)
            .send(newAccount({ roles }))
            .expect(201)
        ).body as { user: { id: string; employeeNumber: string }; provisionalPassword: string };
      const patch = (a: Awaited<ReturnType<typeof admin>>, id: string, body: object) =>
        a.agent.patch(`/api/admin/users/${id}`).set('X-CSRF-Token', a.csrf).send(body);

      it('modifie l’identité, la direction et les rôles, et trace chaque changement avec l’auteur', async () => {
        const a = await admin();
        const { user } = await createTarget(a);
        const dept = await prisma.department.findUniqueOrThrow({ where: { code: 'DT' } });
        const res = await patch(a, user.id, {
          firstName: 'Fatou',
          departmentId: dept.id,
          roles: ['agent', 'editor'],
        }).expect(200);
        expect(res.body).toMatchObject({
          firstName: 'Fatou',
          department: { code: 'DT' },
          roles: ['agent', 'editor'],
        });

        const trail = await auditOf(user.id);
        expect(trail.map((t) => t.action)).toEqual([
          'user.created',
          'user.updated',
          'user.role_changed',
        ]);
        expect(trail[1]!.details).toEqual({ fields: ['firstName', 'departmentId'] });
        expect(trail[2]!.details).toEqual({ from: ['agent'], to: ['agent', 'editor'] });
        expect(trail.slice(1).every((t) => t.userId === a.user.id)).toBe(true);

        // Rien n'est tracé quand les rôles ne changent pas.
        await patch(a, user.id, { roles: ['editor', 'agent'] }).expect(200);
        expect(
          (await auditOf(user.id)).filter((t) => t.action === 'user.role_changed'),
        ).toHaveLength(1);
        await patch(a, user.id, {}).expect(400);
        await patch(a, user.id, { email: 'pas-un-courriel' }).expect(400);
      });

      it('désactiver un compte ferme ses sessions et l’empêche de se connecter ; le réactiver le rétablit', async () => {
        const a = await admin();
        const t = await createTarget(a);
        const victim = request.agent(app.getHttpServer());
        // Le compte est provisoire : on lui fixe un mot de passe définitif pour ouvrir une session valide.
        await prisma.user.update({ where: { id: t.user.id }, data: { mustChangePassword: false } });
        await victim
          .post('/api/auth/login')
          .send({ identifier: t.user.employeeNumber, password: t.provisionalPassword })
          .expect(200);
        await victim.get('/api/auth/me').expect(200);

        await patch(a, t.user.id, { active: false }).expect(200);
        await victim.get('/api/auth/me').expect(401);
        await request(app.getHttpServer())
          .post('/api/auth/login')
          .send({ identifier: t.user.employeeNumber, password: t.provisionalPassword })
          .expect(401);

        await patch(a, t.user.id, { active: true }).expect(200);
        await request(app.getHttpServer())
          .post('/api/auth/login')
          .send({ identifier: t.user.employeeNumber, password: t.provisionalPassword })
          .expect(200);
        expect((await auditOf(t.user.id)).map((x) => x.action)).toEqual(
          expect.arrayContaining(['user.deactivated', 'user.activated']),
        );
      });

      it('lève le blocage temporaire d’un compte', async () => {
        const a = await admin();
        const t = await createTarget(a);
        await prisma.user.update({
          where: { id: t.user.id },
          data: { lockedUntil: new Date(Date.now() + 600_000), failedLoginAttempts: 5 },
        });
        await request(app.getHttpServer())
          .post('/api/auth/login')
          .send({ identifier: t.user.employeeNumber, password: t.provisionalPassword })
          .expect(401);
        const res = await patch(a, t.user.id, { unlock: true }).expect(200);
        expect(res.body.lockedUntil).toBeNull();
        await request(app.getHttpServer())
          .post('/api/auth/login')
          .send({ identifier: t.user.employeeNumber, password: t.provisionalPassword })
          .expect(200);
        expect((await auditOf(t.user.id)).map((x) => x.action)).toContain('user.unlocked');
      });

      it('un administrateur ne peut ni se désactiver ni retirer son propre rôle d’administrateur (pas d’auto-verrouillage)', async () => {
        const a = await admin();
        expect((await patch(a, a.user.id, { active: false })).status).toBe(409);
        expect((await patch(a, a.user.id, { roles: ['agent'] })).status).toBe(409);
        await patch(a, a.user.id, { firstName: 'Awa' }).expect(200);
        await patch(a, a.user.id, { roles: ['agent', 'admin', 'editor'] }).expect(200);
      });

      it('il reste toujours au moins un administrateur actif', async () => {
        const a = await admin();
        const target = await createUser(prisma, ['agent', 'admin']);
        // Isole le cas : seuls `target` et `a` sont administrateurs actifs ; `a` n'est pas dans les rôles d'un autre acteur ci-dessous.
        const others = await prisma.user.findMany({
          where: {
            active: true,
            id: { notIn: [target.id] },
            roles: { some: { role: { code: 'admin' } } },
          },
          select: { id: true },
        });
        await prisma.user.updateMany({
          where: { id: { in: others.map((o) => o.id) } },
          data: { active: false },
        });

        // Un acteur non administrateur, mais détenteur de core.users.manage.
        const editorRole = await prisma.role.findUniqueOrThrow({ where: { code: 'editor' } });
        await prisma.rolePermission.create({
          data: { roleId: editorRole.id, permission: 'core.users.manage' },
        });
        try {
          const actor = await loginAs(app, await createUser(prisma, ['agent', 'editor']));
          const attempt = (body: object) =>
            actor.agent
              .patch(`/api/admin/users/${target.id}`)
              .set('X-CSRF-Token', actor.csrf)
              .send(body);
          const refused = await attempt({ active: false });
          expect(refused.status).toBe(409);
          expect(refused.body.message).toMatch(/au moins un administrateur actif/);
          expect((await attempt({ roles: ['agent'] })).status).toBe(409);
        } finally {
          await prisma.rolePermission.delete({
            where: {
              roleId_permission: { roleId: editorRole.id, permission: 'core.users.manage' },
            },
          });
          await prisma.user.updateMany({
            where: { id: { in: others.map((o) => o.id) } },
            data: { active: true },
          });
        }
        void a;
      });
    });

    describe('réinitialisation du mot de passe (EF-02)', () => {
      it('donne un nouveau mot de passe provisoire, ferme les sessions, lève le blocage et trace l’action', async () => {
        const a = await admin();
        const t = (
          await a.agent
            .post('/api/admin/users')
            .set('X-CSRF-Token', a.csrf)
            .send(newAccount({ password: 'Premier-mot-de-passe-1' }))
            .expect(201)
        ).body;
        await prisma.user.update({
          where: { id: t.user.id },
          data: { mustChangePassword: false, lockedUntil: new Date(Date.now() + 600_000) },
        });

        const res = await a.agent
          .post(`/api/admin/users/${t.user.id}/reset-password`)
          .set('X-CSRF-Token', a.csrf)
          .expect(200);
        expect(res.body.provisionalPassword).toMatch(/^[A-Za-z0-9_-]{20}$/);
        expect(res.body.provisionalPassword).not.toBe('Premier-mot-de-passe-1');

        const stored = await prisma.user.findUniqueOrThrow({ where: { id: t.user.id } });
        expect(stored).toMatchObject({
          mustChangePassword: true,
          lockedUntil: null,
          failedLoginAttempts: 0,
        });
        await request(app.getHttpServer())
          .post('/api/auth/login')
          .send({ identifier: t.user.employeeNumber, password: 'Premier-mot-de-passe-1' })
          .expect(401);
        await request(app.getHttpServer())
          .post('/api/auth/login')
          .send({ identifier: t.user.employeeNumber, password: res.body.provisionalPassword })
          .expect(200);

        const trail = await auditOf(t.user.id);
        expect(trail.map((x) => x.action)).toContain('user.password_reset');
        expect(JSON.stringify(trail)).not.toContain(res.body.provisionalPassword);
      });

      it('refuse de réinitialiser son propre mot de passe, ou celui d’un compte inconnu', async () => {
        const a = await admin();
        await a.agent
          .post(`/api/admin/users/${a.user.id}/reset-password`)
          .set('X-CSRF-Token', a.csrf)
          .expect(409);
        await a.agent
          .post(`/api/admin/users/${randomUUID()}/reset-password`)
          .set('X-CSRF-Token', a.csrf)
          .expect(404);
      });
    });

    describe('rôles et permissions (EF-63)', () => {
      it('liste les cinq rôles, visiteur non connecté compris, avec leurs permissions et leurs effectifs', async () => {
        const { agent } = await admin();
        const res = await agent.get('/api/admin/roles').expect(200);
        expect(res.body.items.map((r: { code: string }) => r.code)).toEqual([
          'visitor',
          'agent',
          'contributor',
          'editor',
          'admin',
        ]);
        const adminRole = res.body.items.find((r: { code: string }) => r.code === 'admin');
        expect(adminRole.permissions).toEqual(
          expect.arrayContaining([
            'core.users.manage',
            'core.roles.manage',
            'core.modules.manage',
            'core.audit.read',
          ]),
        );
        expect(adminRole.users).toBeGreaterThanOrEqual(1);
      });

      it('liste les permissions du noyau et celles des modules installés, avec leur module', async () => {
        const { agent } = await admin();
        const items = (await agent.get('/api/admin/permissions').expect(200)).body.items as {
          permission: string;
          module: string;
        }[];
        expect(items).toEqual(
          expect.arrayContaining([
            { permission: 'core.audit.read', module: 'core' },
            { permission: 'news.publish', module: 'news' },
            { permission: 'documents.upload', module: 'documents' },
          ]),
        );
      });

      it('le visiteur non connecté ne reçoit que des droits de lecture, et aucun compte ne porte ce rôle (AD-11)', async () => {
        const a = await admin();
        const visitorPerms = (await a.agent.get('/api/admin/roles')).body.items.find(
          (r: { code: string }) => r.code === 'visitor',
        ).permissions as string[];
        expect(visitorPerms).toEqual(
          expect.arrayContaining(['home.read', 'news.read', 'documents.read']),
        );
        expect(visitorPerms.every((p) => p.endsWith('.read'))).toBe(true);
        const res = await a.agent
          .put('/api/admin/roles/visitor/permissions')
          .set('X-CSRF-Token', a.csrf)
          .send({ permissions: [...visitorPerms, 'documents.upload'] })
          .expect(400);
        expect(res.body.message).toMatch(/lecture/);
        await a.agent
          .post('/api/admin/users')
          .set('X-CSRF-Token', a.csrf)
          .send(newAccount({ roles: ['visitor'] }))
          .expect(400);
      });

      it('ajuste les permissions d’un rôle : effet immédiat pour ses utilisateurs, traçage des ajouts et retraits', async () => {
        const a = await admin();
        const editor = await createUser(prisma, ['agent', 'editor']);
        const session = await loginAs(app, editor);
        const original = (await a.agent.get('/api/admin/roles')).body.items.find(
          (r: { code: string }) => r.code === 'editor',
        ).permissions as string[];
        const put = (permissions: string[]) =>
          a.agent
            .put('/api/admin/roles/editor/permissions')
            .set('X-CSRF-Token', a.csrf)
            .send({ permissions });
        try {
          await put([...original, 'documents.upload']).expect(200);
          const me = await session.agent.get('/api/auth/me').expect(200);
          expect(me.body.permissions).toContain('documents.upload');

          await put(original.filter((p) => p !== 'news.publish')).expect(200);
          expect((await session.agent.get('/api/auth/me')).body.permissions).not.toContain(
            'news.publish',
          );

          const log = (
            await prisma.auditLog.findMany({
              where: { objectId: 'editor', action: 'role.permissions_changed', userId: a.user.id },
              orderBy: { occurredAt: 'asc' },
            })
          ).slice(-2);
          expect(log[0]!.details).toEqual({ added: ['documents.upload'], removed: [] });
          expect(log[1]!.details).toEqual({
            added: [],
            removed: expect.arrayContaining(['documents.upload', 'news.publish']),
          });
        } finally {
          await put(original).expect(200);
        }
      });

      it('refuse une permission inconnue, un rôle inconnu, ou de retirer ses droits du noyau à l’administrateur', async () => {
        const a = await admin();
        const put = (code: string, permissions: string[]) =>
          a.agent
            .put(`/api/admin/roles/${code}/permissions`)
            .set('X-CSRF-Token', a.csrf)
            .send({ permissions });
        expect((await put('editor', ['inventee.chose'])).status).toBe(400);
        expect((await put('inexistant', [])).status).toBe(404);
        const refused = await put('admin', ['core.audit.read']);
        expect(refused.status).toBe(409);
        expect(refused.body.message).toMatch(/conserver les permissions du noyau/);
        await a.agent
          .put('/api/admin/roles/editor/permissions')
          .set('X-CSRF-Token', a.csrf)
          .send({ permissions: 'x' })
          .expect(400);
        await a.agent
          .put('/api/admin/roles/editor/permissions')
          .send({ permissions: [] })
          .expect(403); // pas de jeton CSRF
      });
    });

    describe('journal d’audit (EF-06)', () => {
      it('est consultable par les détenteurs de core.audit.read : plus récent d’abord, avec l’auteur', async () => {
        const a = await admin();
        const created = await a.agent
          .post('/api/admin/users')
          .set('X-CSRF-Token', a.csrf)
          .send(newAccount())
          .expect(201);
        const res = await a.agent
          .get('/api/admin/audit')
          .query({ userId: a.user.id, action: 'user.created' })
          .expect(200);
        const entry = res.body.items.find(
          (i: { objectId: string }) => i.objectId === created.body.user.id,
        );
        expect(entry).toMatchObject({
          action: 'user.created',
          objectType: 'user',
          user: { id: a.user.id, employeeNumber: a.user.employeeNumber },
        });
        const dates = res.body.items.map((i: { occurredAt: string }) => Date.parse(i.occurredAt));
        expect(dates).toEqual([...dates].sort((x, y) => y - x));
      });

      it('filtre par date, par action et par utilisateur, et pagine', async () => {
        const a = await admin();
        for (let i = 0; i < 3; i++)
          await a.agent
            .post('/api/admin/users')
            .set('X-CSRF-Token', a.csrf)
            .send(newAccount())
            .expect(201);
        const mine = await a.agent
          .get('/api/admin/audit')
          .query({ userId: a.user.id, action: 'user.created' })
          .expect(200);
        expect(mine.body.total).toBe(3);
        const page = await a.agent
          .get('/api/admin/audit')
          .query({ userId: a.user.id, action: 'user.created', pageSize: 2, page: 2 })
          .expect(200);
        expect(page.body.items).toHaveLength(1);

        const future = new Date(Date.now() + 3_600_000).toISOString();
        expect(
          (
            await a.agent
              .get('/api/admin/audit')
              .query({ userId: a.user.id, from: future })
              .expect(200)
          ).body.total,
        ).toBe(0);
        const past = new Date(Date.now() - 3_600_000).toISOString();
        expect(
          (
            await a.agent
              .get('/api/admin/audit')
              .query({ userId: a.user.id, action: 'user.created', from: past, to: future })
              .expect(200)
          ).body.total,
        ).toBe(3);
        await a.agent.get('/api/admin/audit').query({ pageSize: 101 }).expect(400);
        await a.agent.get('/api/admin/audit').query({ userId: 'pas-un-uuid' }).expect(400);
      });

      it('liste les actions présentes pour alimenter le filtre', async () => {
        const a = await admin();
        await a.agent
          .post('/api/admin/users')
          .set('X-CSRF-Token', a.csrf)
          .send(newAccount())
          .expect(201);
        const res = await a.agent.get('/api/admin/audit/actions').expect(200);
        expect(res.body.items).toEqual(expect.arrayContaining(['auth.login', 'user.created']));
      });

      it('ne contient jamais les mots de passe provisoires', async () => {
        const a = await admin();
        const created = await a.agent
          .post('/api/admin/users')
          .set('X-CSRF-Token', a.csrf)
          .send(newAccount())
          .expect(201);
        const reset = await a.agent
          .post(`/api/admin/users/${created.body.user.id}/reset-password`)
          .set('X-CSRF-Token', a.csrf)
          .expect(200);
        const all = await a.agent
          .get('/api/admin/audit')
          .query({ userId: a.user.id, pageSize: 100 })
          .expect(200);
        const text = JSON.stringify(all.body);
        expect(text).not.toContain(created.body.provisionalPassword);
        expect(text).not.toContain(reset.body.provisionalPassword);
        expect(text).not.toContain(PASSWORD);
      });

      it('le journal reste en écriture seule : aucune route ne le modifie', async () => {
        const a = await admin();
        for (const method of ['post', 'put', 'patch', 'delete'] as const) {
          const res = await a.agent[method]('/api/admin/audit')
            .set('X-CSRF-Token', a.csrf)
            .send({});
          expect(res.status, method).toBe(404);
        }
      });
    });
  },
);
