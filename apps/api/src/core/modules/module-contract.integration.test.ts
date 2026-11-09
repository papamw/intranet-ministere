import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';
import { IS_PUBLIC, OPEN_READ, PERMISSIONS } from '../auth/decorators.js';
import { createPrismaClient, type PrismaClient } from '../database/prisma-client.js';
import { seedCore } from '../database/seed-core.js';
import { discoverModules, type DiscoveredModule } from './discovery.js';

const repo = fileURLToPath(new URL('../../../../../', import.meta.url));
const ROLES = ['visitor', 'agent', 'contributor', 'editor', 'admin'];

/**
 * Suite commune à tous les modules (EM-05) : manifeste valide, routes sous le préfixe du module et protégées par
 * des permissions déclarées, tables préfixées, désactivation puis réactivation.
 * Elle tourne aussi sur un module fraîchement produit par `npm run new:module` (EM-04), retiré ensuite.
 */
const sampleId = `zz-sample-${Math.random().toString(36).slice(2, 7)}`;
const sampleFiles = [
  join(repo, 'apps/api/src/modules', sampleId),
  join(repo, 'apps/web/src/modules', sampleId),
  join(repo, `apps/api/prisma/schema/modules/${sampleId}.prisma`),
];
const removeSample = () => sampleFiles.forEach((f) => rmSync(f, { recursive: true, force: true }));

let generatorOutput = '';
if (TEST_DATABASE_URL) {
  generatorOutput = execFileSync(
    process.execPath,
    [join(repo, 'scripts/new-module.mjs'), sampleId, 'Module de test'],
    { cwd: repo, encoding: 'utf8' },
  );
  process.on('exit', removeSample);
}
const all: DiscoveredModule[] = TEST_DATABASE_URL ? await discoverModules() : [];

describe.skipIf(!TEST_DATABASE_URL)(
  'contrat commun des modules (EM-05) et générateur (EM-04)',
  () => {
    let app: INestApplication;
    let prisma: PrismaClient;

    beforeAll(async () => {
      prisma = createPrismaClient(TEST_DATABASE_URL);
      await seedCore(prisma);
      app = await bootApp(all);
    });
    afterAll(async () => {
      removeSample();
      await app.close();
      // Le module d'essai ne laisse rien en base (sauf le journal d'audit, en écriture seule).
      await prisma.module.deleteMany({ where: { code: sampleId } });
      await prisma.rolePermission.deleteMany({
        where: { permission: { startsWith: `${sampleId}.` } },
      });
      await prisma.setting.deleteMany({ where: { key: `modules.${sampleId}.permissions` } });
      await prisma.$disconnect();
    });

    describe('générateur new:module (EM-04)', () => {
      it('crée le squelette complet sans toucher au noyau', () => {
        const created = [...generatorOutput.matchAll(/^ {2}(\S+)$/gm)].map((m) => m[1]!);
        expect(created.length).toBeGreaterThanOrEqual(7);
        // Tout ce qui est créé vit dans un dossier de module : aucun fichier du noyau n'est écrit.
        for (const path of created) expect(path).toMatch(/\/(modules)\//);
        expect(created.some((p) => p.endsWith('manifest.ts'))).toBe(true);
        expect(created.some((p) => p.endsWith('.controller.ts'))).toBe(true);
        expect(created.some((p) => p.endsWith('page.tsx'))).toBe(true);
        expect(created.some((p) => p.endsWith('.prisma'))).toBe(true);
        expect(created.some((p) => p.endsWith('README.md'))).toBe(true);
      });

      it('refuse un identifiant réservé, invalide ou déjà pris', () => {
        const run = (id: string) => {
          try {
            execFileSync(process.execPath, [join(repo, 'scripts/new-module.mjs'), id], {
              cwd: repo,
              stdio: 'pipe',
            });
            return 0;
          } catch (e) {
            return (e as { status: number }).status;
          }
        };
        expect(run('auth')).toBe(1);
        expect(run('Mauvais_Nom')).toBe(1);
        expect(run(sampleId)).toBe(1);
      });

      it('le module généré s’inscrit seul, apparaît dans le menu et disparaît quand on le désactive', async () => {
        const row = await prisma.module.findUniqueOrThrow({ where: { code: sampleId } });
        expect(row).toMatchObject({
          enabled: true,
          installed: true,
          core: false,
          name: 'Module de test',
        });

        const { agent } = await loginAs(app, await createUser(prisma, ['agent']));
        const ids = async () =>
          ((await agent.get('/api/menu').expect(200)).body.items as { id: string }[]).map(
            (i) => i.id,
          );
        expect(await ids()).toContain(sampleId);

        const admin = await loginAs(app, await createUser(prisma, ['agent', 'admin']));
        await admin.agent
          .patch(`/api/admin/modules/${sampleId}`)
          .set('X-CSRF-Token', admin.csrf)
          .send({ enabled: false })
          .expect(200);
        expect(await ids()).not.toContain(sampleId);
        await agent.get(`/api/${sampleId}/ping`).expect(404);
        await admin.agent
          .patch(`/api/admin/modules/${sampleId}`)
          .set('X-CSRF-Token', admin.csrf)
          .send({ enabled: true })
          .expect(200);
        expect(await ids()).toContain(sampleId);
        await agent.get(`/api/${sampleId}/ping`).expect(200);
      });
    });

    // Une section par module, y compris celui qui vient d'être généré.
    for (const m of all) {
      const { id } = m.manifest;

      describe(`contrat du module « ${id} »`, () => {
        it('a un README (EM-07) et des permissions préfixées dont les rôles existent', () => {
          expect(existsSync(join(m.dir, 'README.md'))).toBe(true);
          for (const [permission, roles] of Object.entries(m.manifest.permissions)) {
            expect(permission.startsWith(`${id}.`)).toBe(true);
            for (const role of roles) expect(ROLES).toContain(role);
          }
          for (const role of m.manifest.defaultRoles) expect(ROLES).toContain(role);
        });

        it('ne déclare que des tables préfixées de son nom (AD-03)', () => {
          const file = join(repo, 'apps/api/prisma/schema/modules', `${id}.prisma`);
          if (!existsSync(file)) return;
          const prefix = `${id.replaceAll('-', '_')}_`;
          const maps = [...readFileSync(file, 'utf8').matchAll(/^\s*@@map\("([^"]+)"\)/gm)].map(
            (x) => x[1]!,
          );
          for (const table of maps) expect(table.startsWith(prefix), table).toBe(true);
        });

        const controllers: (new () => object)[] = m.nestModule
          ? (Reflect.getMetadata('controllers', m.nestModule) ?? [])
          : [];
        const routes = controllers.flatMap((controller) => {
          const base = String(Reflect.getMetadata('path', controller) ?? '').replace(/^\//, '');
          return Object.getOwnPropertyNames(controller.prototype)
            .map((name) => ({
              name,
              fn: (controller.prototype as Record<string, unknown>)[name] as object,
            }))
            .filter(
              ({ fn }) =>
                typeof fn === 'function' && Reflect.getMetadata('method', fn) !== undefined,
            )
            .map(({ name, fn }) => ({
              controller,
              name,
              base,
              method: Reflect.getMetadata('method', fn) as number,
              path: `${base}/${String(Reflect.getMetadata('path', fn) ?? '').replace(/^\//, '')}`.replace(
                /\/$/,
                '',
              ),
              permissions: (Reflect.getMetadata(PERMISSIONS, fn) ??
                Reflect.getMetadata(PERMISSIONS, controller) ??
                []) as string[],
              isPublic: Boolean(
                Reflect.getMetadata(IS_PUBLIC, fn) ?? Reflect.getMetadata(IS_PUBLIC, controller),
              ),
              openRead: Boolean(
                Reflect.getMetadata(OPEN_READ, fn) ?? Reflect.getMetadata(OPEN_READ, controller),
              ),
            }));
        });

        it('place toutes ses routes sous /api/<id>/ et protège chacune par une permission qu’il déclare', () => {
          for (const r of routes) {
            expect(r.base === id || r.base.startsWith(`${id}/`), `${r.name} : préfixe`).toBe(true);
            expect(r.isPublic, `${r.name} : route publique interdite`).toBe(false);
            expect(r.permissions.length, `${r.name} : permission requise`).toBeGreaterThan(0);
            for (const p of r.permissions)
              expect(Object.keys(m.manifest.permissions), `${r.name} : ${p}`).toContain(p);
          }
        });

        it('rend ses routes 404 une fois désactivé, avant tout contrôle de droits, puis les retrouve à la réactivation (EM-02)', async () => {
          if (m.manifest.core || m.manifest.comingSoon) return;
          const get = routes.filter((r) => r.method === 0 && !r.path.includes(':'));
          const unauth = request(app.getHttpServer());
          const agent = await loginAs(app, await createUser(prisma, ['agent']));
          const admin = await loginAs(app, await createUser(prisma, ['agent', 'admin']));
          const toggle = (enabled: boolean) =>
            admin.agent
              .patch(`/api/admin/modules/${id}`)
              .set('X-CSRF-Token', admin.csrf)
              .send({ enabled })
              .expect(200);
          const menuIds = async () =>
            ((await agent.agent.get('/api/menu').expect(200)).body.items as { id: string }[]).map(
              (i) => i.id,
            );

          const permsOf = async (u: typeof agent) =>
            (await u.agent.get('/api/auth/me').expect(200)).body.permissions as string[];
          const [agentPerms, adminPerms] = [await permsOf(agent), await permsOf(admin)];
          const visitorPerms = (
            await prisma.rolePermission.findMany({ where: { role: { code: 'visitor' } } })
          ).map((p) => p.permission);
          for (const r of get) {
            // Sans session : 401, sauf une route en lecture libre dont le visiteur a les droits (AD-11).
            const open = r.openRead && r.permissions.every((p) => visitorPerms.includes(p));
            await unauth.get(`/api/${r.path}`).expect(open ? 200 : 401);
            // Module actif : 200 si l'utilisateur détient les permissions de la route, sinon 403.
            const expected = (perms: string[]) =>
              r.permissions.every((p) => perms.includes(p)) ? 200 : 403;
            await agent.agent.get(`/api/${r.path}`).expect(expected(agentPerms));
            await admin.agent.get(`/api/${r.path}`).expect(expected(adminPerms));
          }
          await toggle(false);
          for (const r of get) {
            await agent.agent.get(`/api/${r.path}`).expect(404);
            await admin.agent.get(`/api/${r.path}`).expect(404);
          }
          expect(await menuIds()).not.toContain(id);

          await toggle(true);
          for (const r of get) {
            expect((await admin.agent.get(`/api/${r.path}`)).status, r.path).not.toBe(404);
          }
          expect(await menuIds()).toContain(id);
          // Les données ne sont pas touchées par la désactivation : la ligne du module existe toujours.
          expect(await prisma.module.count({ where: { code: id } })).toBe(1);
        });
      });
    }
  },
);
