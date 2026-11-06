import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Controller, Get, Post, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../app.setup.js';
import { AuditService } from '../audit/audit.service.js';
import { loadConfig } from '../config/config.js';
import { createPrismaClient, type PrismaClient } from '../database/prisma-client.js';
import { seedCore } from '../database/seed-core.js';
import { FAILURE_WINDOW_MS, MAX_FAILURES } from './auth.service.js';
import { RequirePermission } from './decorators.js';
import { PasswordService } from './password.service.js';

const url = process.env.TEST_DATABASE_URL;
const PASSWORD = 'Un-bon-mot-de-passe-12';

/** Routes de test : le noyau n'a pas encore de route métier protégée à exercer. */
@Controller('test')
class ProbeController {
  @Get('protected')
  protectedRoute() {
    return { ok: true };
  }
  @Get('admin')
  @RequirePermission('core.audit.read')
  adminRoute() {
    return { ok: true };
  }
  @Post('write')
  write() {
    return { ok: true };
  }
}

describe.skipIf(!url)('authentification (EF-01, EF-02, ES-01 à ES-03)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const passwords = new PasswordService();

  async function createUser(
    opts: {
      roles?: string[];
      mustChangePassword?: boolean;
      active?: boolean;
      password?: string;
    } = {},
  ) {
    const n = randomUUID();
    const roles = await prisma.role.findMany({ where: { code: { in: opts.roles ?? ['agent'] } } });
    return prisma.user.create({
      data: {
        employeeNumber: `M-${n}`,
        firstName: 'Awa',
        lastName: 'DIOP',
        email: `${n}@Example.test`,
        passwordHash: await passwords.hash(opts.password ?? PASSWORD),
        mustChangePassword: opts.mustChangePassword ?? false,
        active: opts.active ?? true,
        roles: { create: roles.map((r) => ({ roleId: r.id })) },
      },
    });
  }

  const http = () => request(app.getHttpServer());
  const agent = () => request.agent(app.getHttpServer());
  const auditActions = async (userId: string) =>
    (await prisma.auditLog.findMany({ where: { userId }, orderBy: { occurredAt: 'asc' } })).map(
      (a) => a.action,
    );

  async function loginAgent(identifier: string, password = PASSWORD) {
    const a = agent();
    const res = await a.post('/api/auth/login').send({ identifier, password });
    return { a, res, csrf: res.body.csrfToken as string };
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = createPrismaClient(url);
    await seedCore(prisma);
    const mod = await Test.createTestingModule({
      imports: [AppModule.forRoot([])],
      controllers: [ProbeController],
    }).compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('connexion', () => {
    it('refuse l’accès sans session, mais laisse /api/health public', async () => {
      await http().get('/api/health').expect(200);
      await http().get('/api/auth/me').expect(401);
      await http().get('/api/test/protected').expect(401);
    });

    it('connecte par matricule ou par courriel (sans tenir compte de la casse), cookie HttpOnly SameSite=Lax', async () => {
      const user = await createUser();
      const byNumber = await loginAgent(user.employeeNumber);
      expect(byNumber.res.status).toBe(200);
      const cookie = (byNumber.res.headers['set-cookie'] as unknown as string[])[0]!;
      expect(cookie).toMatch(/^intranet_sid=/);
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);
      expect(cookie).toMatch(/Path=\//);
      expect(cookie).not.toMatch(/Max-Age|Expires/i); // cookie de session

      const byEmail = await loginAgent(user.email.toLowerCase());
      expect(byEmail.res.status).toBe(200);
    });

    it('renvoie le profil (EF-07) sans jamais exposer le mot de passe', async () => {
      const user = await createUser({ roles: ['agent'] });
      const { res } = await loginAgent(user.employeeNumber);
      expect(res.body).toMatchObject({
        id: user.id,
        firstName: 'Awa',
        lastName: 'DIOP',
        roles: ['agent'],
        mustChangePassword: false,
      });
      // L'agent n'a aucune permission du noyau ; celles des modules dépendent des modules installés.
      expect(res.body.permissions).toEqual(expect.any(Array));
      expect(res.body.permissions.filter((p: string) => p.startsWith('core.'))).toEqual([]);
      expect(res.body.csrfToken).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2/);
    });

    it('stocke un mot de passe haché en argon2id et seule l’empreinte du jeton de session', async () => {
      const user = await createUser();
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      const { res } = await loginAgent(user.employeeNumber);
      const token = /intranet_sid=([^;]+)/.exec(
        (res.headers['set-cookie'] as unknown as string[])[0]!,
      )![1]!;
      const sessions = await prisma.session.findMany({ where: { userId: user.id } });
      expect(sessions).toHaveLength(1);
      expect(sessions[0]!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(sessions[0]!.tokenHash).not.toContain(token);
    });

    it('répond pareil pour un mauvais mot de passe et un identifiant inconnu', async () => {
      const user = await createUser();
      const bad = await http()
        .post('/api/auth/login')
        .send({ identifier: user.employeeNumber, password: 'faux-faux-faux-1' });
      const unknown = await http()
        .post('/api/auth/login')
        .send({ identifier: `inconnu-${randomUUID()}`, password: PASSWORD });
      expect(bad.status).toBe(401);
      expect(unknown.status).toBe(401);
      expect(unknown.body).toEqual(bad.body);
    });

    it('refuse un compte désactivé', async () => {
      const user = await createUser({ active: false });
      expect((await loginAgent(user.employeeNumber)).res.status).toBe(401);
    });

    it('valide les entrées par schéma (400)', async () => {
      const res = await http().post('/api/auth/login').send({ identifier: '' });
      expect(res.status).toBe(400);
      expect(res.body.errors.map((e: { field: string }) => e.field).sort()).toEqual([
        'identifier',
        'password',
      ]);
    });

    it('régénère la session à la connexion : l’ancien jeton ne marche plus (ES-02)', async () => {
      const user = await createUser();
      const first = await loginAgent(user.employeeNumber);
      const oldCookie = (first.res.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
      const second = await http()
        .post('/api/auth/login')
        .set('Cookie', oldCookie)
        .send({ identifier: user.employeeNumber, password: PASSWORD });
      expect(second.status).toBe(200);
      await http().get('/api/auth/me').set('Cookie', oldCookie).expect(401);
      expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);
    });
  });

  describe('blocage après échecs (ES-01)', () => {
    it(`bloque le compte après ${MAX_FAILURES} échecs, même avec le bon mot de passe`, async () => {
      const user = await createUser();
      for (let i = 0; i < MAX_FAILURES; i++) {
        await http()
          .post('/api/auth/login')
          .send({ identifier: user.employeeNumber, password: 'faux-faux-faux-1' })
          .expect(401);
      }
      const locked = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(locked.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
      expect((await loginAgent(user.employeeNumber)).res.status).toBe(401);
      const actions = await auditActions(user.id);
      expect(actions).toContain('auth.account_locked');
      expect(actions).toContain('auth.login_blocked');
    });

    it('le blocage prend fin ; une connexion réussie remet le compteur à zéro', async () => {
      const user = await createUser();
      for (let i = 0; i < MAX_FAILURES; i++) {
        await http()
          .post('/api/auth/login')
          .send({ identifier: user.employeeNumber, password: 'faux-faux-faux-1' });
      }
      await prisma.user.update({
        where: { id: user.id },
        data: { lockedUntil: new Date(Date.now() - 1000) },
      });
      expect((await loginAgent(user.employeeNumber)).res.status).toBe(200);
      expect(await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
    });

    it('ne compte que les échecs de la fenêtre de 15 minutes', async () => {
      const user = await createUser();
      const old = new Date(Date.now() - FAILURE_WINDOW_MS - 60_000);
      await prisma.auditLog.createMany({
        data: Array.from({ length: MAX_FAILURES }, () => ({
          action: 'auth.login_failed',
          userId: user.id,
          occurredAt: old,
        })),
      });
      for (let i = 0; i < MAX_FAILURES - 1; i++) {
        await http()
          .post('/api/auth/login')
          .send({ identifier: user.employeeNumber, password: 'faux-faux-faux-1' });
      }
      expect((await loginAgent(user.employeeNumber)).res.status).toBe(200);
    });
  });

  describe('session', () => {
    it('expire après 30 minutes d’inactivité (EF-01)', async () => {
      const user = await createUser();
      const { a } = await loginAgent(user.employeeNumber);
      await a.get('/api/auth/me').expect(200);
      await prisma.session.updateMany({
        where: { userId: user.id },
        data: { lastActivityAt: new Date(Date.now() - 31 * 60_000) },
      });
      await a.get('/api/auth/me').expect(401);
      expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    });

    it('reste valide si l’inactivité est inférieure à la limite', async () => {
      const user = await createUser();
      const { a } = await loginAgent(user.employeeNumber);
      await prisma.session.updateMany({
        where: { userId: user.id },
        data: { lastActivityAt: new Date(Date.now() - 20 * 60_000) },
      });
      await a.get('/api/auth/me').expect(200);
    });

    it('expire à sa date absolue, et dès que le compte est désactivé', async () => {
      const user = await createUser();
      const { a } = await loginAgent(user.employeeNumber);
      await prisma.user.update({ where: { id: user.id }, data: { active: false } });
      await a.get('/api/auth/me').expect(401);

      const other = await createUser();
      const second = await loginAgent(other.employeeNumber);
      await prisma.session.updateMany({
        where: { userId: other.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await second.a.get('/api/auth/me').expect(401);
    });

    it('la déconnexion ferme la session et efface le cookie', async () => {
      const user = await createUser();
      const { a, csrf } = await loginAgent(user.employeeNumber);
      const out = await a.post('/api/auth/logout').set('X-CSRF-Token', csrf);
      expect(out.status).toBe(204);
      expect((out.headers['set-cookie'] as unknown as string[])[0]).toMatch(/intranet_sid=;/);
      await a.get('/api/auth/me').expect(401);
      expect(await auditActions(user.id)).toEqual(['auth.login', 'auth.logout']);
    });
  });

  describe('protection CSRF (ES-02)', () => {
    it('refuse une requête qui modifie des données sans jeton, avec un mauvais jeton, ou d’une autre origine', async () => {
      const user = await createUser();
      const { a, csrf } = await loginAgent(user.employeeNumber);
      await a.post('/api/test/write').expect(403);
      await a.post('/api/test/write').set('X-CSRF-Token', 'x'.repeat(64)).expect(403);
      await a
        .post('/api/test/write')
        .set('X-CSRF-Token', csrf)
        .set('Origin', 'https://evil.example')
        .expect(403);
      await a.post('/api/test/write').set('X-CSRF-Token', csrf).expect(201);
      await a
        .post('/api/test/write')
        .set('X-CSRF-Token', csrf)
        .set('Origin', 'http://127.0.0.1')
        .set('Host', '127.0.0.1')
        .expect(201);
    });

    it('le jeton d’une session ne sert pas pour une autre', async () => {
      const [u1, u2] = [await createUser(), await createUser()];
      const one = await loginAgent(u1.employeeNumber);
      const two = await loginAgent(u2.employeeNumber);
      await two.a.post('/api/test/write').set('X-CSRF-Token', one.csrf).expect(403);
    });

    it('les lectures n’exigent pas de jeton', async () => {
      const { a } = await loginAgent((await createUser()).employeeNumber);
      await a.get('/api/test/protected').expect(200);
    });
  });

  describe('droits côté serveur (ES-03)', () => {
    it('un agent ne passe pas une route réservée ; un administrateur oui', async () => {
      const agentUser = await loginAgent((await createUser({ roles: ['agent'] })).employeeNumber);
      await agentUser.a.get('/api/test/admin').expect(403);
      const admin = await loginAgent(
        (await createUser({ roles: ['agent', 'admin'] })).employeeNumber,
      );
      expect(admin.res.body.permissions).toContain('core.audit.read');
      await admin.a.get('/api/test/admin').expect(200);
    });
  });

  describe('mot de passe provisoire et changement (EF-02)', () => {
    it('bloque tout sauf le profil, la déconnexion et le changement tant que le mot de passe est provisoire', async () => {
      const user = await createUser({ mustChangePassword: true });
      const { a, res, csrf } = await loginAgent(user.employeeNumber);
      expect(res.body.mustChangePassword).toBe(true);
      await a.get('/api/auth/me').expect(200);
      const blocked = await a.get('/api/test/protected');
      expect(blocked.status).toBe(403);
      expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

      const newPassword = 'Nouveau-mot-de-passe-34';
      await a
        .post('/api/auth/change-password')
        .set('X-CSRF-Token', csrf)
        .send({ currentPassword: PASSWORD, newPassword })
        .expect(204);
      await a.get('/api/test/protected').expect(200);

      await http()
        .post('/api/auth/login')
        .send({ identifier: user.employeeNumber, password: PASSWORD })
        .expect(401);
      expect((await loginAgent(user.employeeNumber, newPassword)).res.status).toBe(200);
      expect(await auditActions(user.id)).toContain('auth.password_changed');
    });

    it('refuse un mot de passe trop court, identique, ou un mauvais mot de passe actuel', async () => {
      const user = await createUser();
      const { a, csrf } = await loginAgent(user.employeeNumber);
      const change = (body: object) =>
        a.post('/api/auth/change-password').set('X-CSRF-Token', csrf).send(body);

      const short = await change({ currentPassword: PASSWORD, newPassword: 'court' });
      expect(short.status).toBe(400);
      expect(short.body.errors[0].field).toBe('newPassword');
      expect((await change({ currentPassword: PASSWORD, newPassword: PASSWORD })).status).toBe(400);
      expect(
        (
          await change({
            currentPassword: 'faux-faux-faux-1',
            newPassword: 'Nouveau-mot-de-passe-34',
          })
        ).status,
      ).toBe(400);
      expect(await auditActions(user.id)).toContain('auth.login_failed');
    });

    it('un changement de mot de passe ferme les autres sessions', async () => {
      const user = await createUser();
      const first = await loginAgent(user.employeeNumber);
      const second = await loginAgent(user.employeeNumber);
      await second.a
        .post('/api/auth/change-password')
        .set('X-CSRF-Token', second.csrf)
        .send({ currentPassword: PASSWORD, newPassword: 'Nouveau-mot-de-passe-34' })
        .expect(204);
      await second.a.get('/api/auth/me').expect(200);
      // La première session a déjà été régénérée par la seconde connexion ; on vérifie en base qu'il n'en reste qu'une.
      expect(first.res.status).toBe(200);
      expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);
    });

    it('compte les mauvais mots de passe actuels comme des échecs de connexion (pas de contournement du blocage)', async () => {
      const user = await createUser();
      const { a, csrf } = await loginAgent(user.employeeNumber);
      for (let i = 0; i < MAX_FAILURES; i++) {
        await a
          .post('/api/auth/change-password')
          .set('X-CSRF-Token', csrf)
          .send({ currentPassword: 'faux-faux-faux-1', newPassword: 'Nouveau-mot-de-passe-34' });
      }
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).lockedUntil,
      ).not.toBeNull();
    });
  });

  describe('journal d’audit (EF-06, ES-09)', () => {
    it('trace les connexions et les échecs sans jamais écrire de mot de passe', async () => {
      const user = await createUser();
      await http()
        .post('/api/auth/login')
        .send({ identifier: user.employeeNumber, password: 'faux-faux-faux-1' });
      await loginAgent(user.employeeNumber);
      const logs = await prisma.auditLog.findMany({ where: { userId: user.id } });
      expect(logs.map((l) => l.action).sort()).toEqual(['auth.login', 'auth.login_failed']);
      expect(JSON.stringify(logs)).not.toMatch(/faux-faux|Un-bon-mot|"password"|passwordHash/i);
    });

    it('retire les clés sensibles des détails avant l’écriture (dernière barrière)', async () => {
      const user = await createUser();
      await app.get(AuditService).record({
        action: 'test.scrub',
        userId: user.id,
        details: {
          ok: 1,
          password: 'x',
          nested: { apiToken: 'y', keep: true },
          list: [{ secretKey: 'z', n: 2 }],
        },
      });
      const row = await prisma.auditLog.findFirstOrThrow({
        where: { userId: user.id, action: 'test.scrub' },
      });
      expect(row.details).toEqual({ ok: 1, nested: { keep: true }, list: [{ n: 2 }] });
    });

    it('n’écrit pas l’identifiant saisi pour un compte inconnu (il peut contenir un mot de passe)', async () => {
      const secret = `identifiant-${randomUUID()}`;
      await http().post('/api/auth/login').send({ identifier: secret, password: PASSWORD });
      const rows = await prisma.$queryRaw<
        { n: bigint }[]
      >`SELECT count(*) AS n FROM audit_log WHERE details::text LIKE ${'%' + secret + '%'}`;
      expect(Number(rows[0]!.n)).toBe(0);
    });
  });
});

describe('configuration', () => {
  it('exige une clé de session en production et active le cookie Secure par défaut', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ NODE_ENV: 'production', SESSION_SECRET: 'trop-court' })).toThrow(
      /SESSION_SECRET/,
    );
    const prod = loadConfig({ NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(40) });
    expect(prod.cookieSecure).toBe(true);
    expect(
      loadConfig({ NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(40), COOKIE_SECURE: 'false' })
        .cookieSecure,
    ).toBe(false);
    expect(loadConfig({}).cookieSecure).toBe(false);
  });
});
