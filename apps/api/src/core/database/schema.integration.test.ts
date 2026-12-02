import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from './prisma-client.js';
import { seedCore } from './seed-core.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('modèle de données du noyau (PostgreSQL)', () => {
  let prisma: PrismaClient;

  const newUser = (extra: Record<string, unknown> = {}) => {
    const n = randomUUID();
    return {
      employeeNumber: `M-${n}`,
      firstName: 'Awa',
      lastName: 'DIOP',
      email: `${n}@example.test`,
      passwordHash: 'hash-de-test',
      ...extra,
    };
  };

  beforeAll(async () => {
    prisma = createPrismaClient(url);
    await seedCore(prisma);
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('données de référence', () => {
    it('le seed est idempotent : cinq rôles (visiteur compris), pas de doublon', async () => {
      await seedCore(prisma);
      const roles = await prisma.role.findMany({ orderBy: { code: 'asc' } });
      expect(roles.map((r) => r.code)).toEqual([
        'admin',
        'agent',
        'contributor',
        'editor',
        'visitor',
      ]);
    });

    it('seul l’administrateur consulte le journal d’audit', async () => {
      const holders = await prisma.rolePermission.findMany({
        where: { permission: 'core.audit.read' },
        include: { role: true },
      });
      expect(holders.map((h) => h.role.code)).toEqual(['admin']);
    });

    it('un paramètre modifié par l’administrateur survit à un nouveau seed', async () => {
      await prisma.setting.update({ where: { key: 'session.idle_minutes' }, data: { value: 45 } });
      await seedCore(prisma);
      expect(
        (await prisma.setting.findUniqueOrThrow({ where: { key: 'session.idle_minutes' } })).value,
      ).toBe(45);
      await prisma.setting.update({ where: { key: 'session.idle_minutes' }, data: { value: 30 } });
    });
  });

  describe('utilisateurs', () => {
    it('applique les valeurs par défaut (actif, mot de passe à changer)', async () => {
      const u = await prisma.user.create({ data: newUser() });
      expect(u).toMatchObject({
        active: true,
        mustChangePassword: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });
      expect(u.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(u.createdAt).toBeInstanceOf(Date);
    });

    it('refuse un courriel ou un matricule déjà utilisé', async () => {
      const data = newUser();
      await prisma.user.create({ data });
      await expect(
        prisma.user.create({ data: { ...newUser(), email: data.email } }),
      ).rejects.toThrow();
      await expect(
        prisma.user.create({ data: { ...newUser(), employeeNumber: data.employeeNumber } }),
      ).rejects.toThrow();
    });

    it('les rôles s’additionnent ; supprimer l’utilisateur supprime ses liens et ses sessions', async () => {
      const [agent, editor] = await Promise.all([
        prisma.role.findUniqueOrThrow({ where: { code: 'agent' } }),
        prisma.role.findUniqueOrThrow({ where: { code: 'editor' } }),
      ]);
      const u = await prisma.user.create({
        data: {
          ...newUser(),
          roles: { create: [{ roleId: agent.id }, { roleId: editor.id }] },
          sessions: {
            create: { tokenHash: randomUUID(), expiresAt: new Date(Date.now() + 3_600_000) },
          },
        },
      });
      expect(await prisma.userRole.count({ where: { userId: u.id } })).toBe(2);
      await prisma.user.delete({ where: { id: u.id } });
      expect(await prisma.userRole.count({ where: { userId: u.id } })).toBe(0);
      expect(await prisma.session.count({ where: { userId: u.id } })).toBe(0);
    });

    it('refuse de supprimer une direction ou un rôle encore utilisés', async () => {
      const dept = await prisma.department.findUniqueOrThrow({ where: { code: 'DR' } });
      const role = await prisma.role.findUniqueOrThrow({ where: { code: 'agent' } });
      const u = await prisma.user.create({
        data: { ...newUser({ departmentId: dept.id }), roles: { create: { roleId: role.id } } },
      });
      await expect(prisma.department.delete({ where: { id: dept.id } })).rejects.toThrow();
      await expect(prisma.role.delete({ where: { id: role.id } })).rejects.toThrow();
      await prisma.user.delete({ where: { id: u.id } });
    });

    it('le jeton de session n’existe qu’une fois', async () => {
      const token = randomUUID();
      const u = await prisma.user.create({ data: newUser() });
      const s = { tokenHash: token, userId: u.id, expiresAt: new Date(Date.now() + 1000) };
      await prisma.session.create({ data: s });
      await expect(prisma.session.create({ data: s })).rejects.toThrow();
    });
  });

  describe('modules', () => {
    it('un module a ses rôles destinataires ; supprimer le module retire ces liens', async () => {
      const agent = await prisma.role.findUniqueOrThrow({ where: { code: 'agent' } });
      const m = await prisma.module.create({
        data: {
          code: `test-${randomUUID()}`,
          name: 'Module de test',
          version: '1.0.0',
          row: 'complementary',
          route: '/test',
          audience: { create: { roleId: agent.id } },
        },
      });
      expect(m).toMatchObject({ enabled: true, core: false, installed: true });
      await prisma.module.delete({ where: { id: m.id } });
      expect(await prisma.moduleRole.count({ where: { moduleId: m.id } })).toBe(0);
    });
  });

  describe('journal d’audit en écriture seule', () => {
    it('accepte l’ajout', async () => {
      const entry = await prisma.auditLog.create({
        data: { action: 'auth.login', objectType: 'user', details: { via: 'test' } },
      });
      expect(entry.occurredAt).toBeInstanceOf(Date);
    });

    it('refuse la modification, même par SQL direct', async () => {
      const entry = await prisma.auditLog.create({ data: { action: 'auth.login' } });
      await expect(
        prisma.auditLog.update({ where: { id: entry.id }, data: { action: 'x' } }),
      ).rejects.toThrow(/écriture seule/);
      await expect(
        prisma.$executeRaw`UPDATE audit_log SET action = 'x' WHERE id = ${entry.id}::uuid`,
      ).rejects.toThrow(/écriture seule/);
    });

    it('refuse la suppression et le vidage', async () => {
      const entry = await prisma.auditLog.create({ data: { action: 'auth.login' } });
      await expect(prisma.auditLog.delete({ where: { id: entry.id } })).rejects.toThrow(
        /écriture seule/,
      );
      await expect(prisma.$executeRawUnsafe('TRUNCATE audit_log')).rejects.toThrow(
        /écriture seule/,
      );
    });

    it('un utilisateur qui a des traces ne peut pas être supprimé', async () => {
      const u = await prisma.user.create({ data: newUser() });
      await prisma.auditLog.create({ data: { action: 'document.download', userId: u.id } });
      await expect(prisma.user.delete({ where: { id: u.id } })).rejects.toThrow();
    });
  });

  describe('file de tâches (AD-05)', () => {
    it('deux exécuteurs simultanés ne réservent jamais la même tâche', async () => {
      const type = `test.${randomUUID()}`;
      await prisma.job.createMany({ data: [{ type }, { type }] });

      const claim = (worker: string) =>
        prisma.$transaction(async (tx) => {
          const rows = await tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM jobs WHERE type = ${type} AND status = 'pending' AND run_at <= now()
            ORDER BY run_at LIMIT 1 FOR UPDATE SKIP LOCKED`;
          const id = rows[0]?.id;
          if (id) {
            await tx.job.update({
              where: { id },
              data: { status: 'running', lockedBy: worker, lockedAt: new Date() },
            });
            await new Promise((r) => setTimeout(r, 100)); // garde le verrou le temps que l'autre essaie
          }
          return id;
        });

      const [a, b] = await Promise.all([claim('w1'), claim('w2')]);
      expect(a).toBeDefined();
      expect(b).toBeDefined();
      expect(a).not.toBe(b);
    });
  });
});
