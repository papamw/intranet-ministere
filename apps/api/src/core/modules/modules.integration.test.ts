import 'reflect-metadata';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';
import { createPrismaClient, type PrismaClient } from '../database/prisma-client.js';
import { seedCore } from '../database/seed-core.js';
import { discoverModules } from './discovery.js';
import { ModuleRegistryService, assertCompatible } from './registry.service.js';

const realModules = await discoverModules();
const ids = realModules.map((m) => m.manifest.id);

describe('contrat du manifeste (EM-05, EM-06)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'modules-'));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  async function discoverFrom(folder: string, manifest: Record<string, unknown>) {
    const dir = join(tmp, `case-${Math.random().toString(36).slice(2)}`);
    mkdirSync(join(dir, folder), { recursive: true });
    writeFileSync(join(dir, folder, 'manifest.js'), `export default ${JSON.stringify(manifest)};`);
    return discoverModules({ dir });
  }

  const valid = {
    id: 'sample',
    name: 'Exemple',
    version: '1.0.0',
    minCoreVersion: '1.0.0',
    route: '/sample',
    row: 'complementary',
    order: 1,
  };

  it('accepte un manifeste valide et applique les valeurs par défaut', async () => {
    const [m] = await discoverFrom('sample', valid);
    expect(m!.manifest).toMatchObject({
      id: 'sample',
      core: false,
      comingSoon: false,
      defaultEnabled: true,
      defaultRoles: [],
      permissions: {},
    });
  });

  it.each([
    ['identifiant réservé au noyau', 'auth', { ...valid, id: 'auth' }],
    ['dossier différent de l’identifiant', 'autre', valid],
    ['dépendance à un autre module', 'sample', { ...valid, dependencies: ['news'] }],
    [
      'permission sans le préfixe du module',
      'sample',
      { ...valid, permissions: { 'news.publish': ['admin'] } },
    ],
    ['champ inconnu', 'sample', { ...valid, surprise: true }],
    ['module « bientôt disponible » activé', 'sample', { ...valid, comingSoon: true }],
    ['version invalide', 'sample', { ...valid, version: 'v1' }],
  ])('refuse un manifeste invalide : %s', async (_label, folder, manifest) => {
    await expect(discoverFrom(folder, manifest)).rejects.toThrow(/Module/);
  });

  it('refuse un module qui exige un noyau plus récent ou d’une autre version majeure (EM-06)', () => {
    expect(() => assertCompatible('x', '1.0.0', '1.0.0')).not.toThrow();
    expect(() => assertCompatible('x', '1.1.0', '1.4.2')).not.toThrow();
    expect(() => assertCompatible('x', '1.1.0', '1.0.0')).toThrow(/exige le noyau 1.1.0/);
    expect(() => assertCompatible('x', '1.0.0', '2.0.0')).toThrow(/exige le noyau/);
    expect(() => assertCompatible('x', '2.0.0', '1.9.9')).toThrow(/exige le noyau/);
  });

  it('les modules livrés sont tous valides et ont un README (EM-07)', async () => {
    expect(ids).toEqual([
      'admin',
      'applications',
      'assistant',
      'contacts',
      'directory',
      'documentation',
      'documents',
      'home',
      'media',
      'news',
      'rooms',
      'statistics',
      'support',
      'tools',
      'training',
    ]);
    for (const m of realModules)
      expect(existsSync(join(m.dir, 'README.md')), m.manifest.id).toBe(true);
  });
});

describe.skipIf(!TEST_DATABASE_URL)(
  'registre, menu et administration des modules (PostgreSQL)',
  () => {
    let prisma: PrismaClient;
    let app: INestApplication;

    beforeAll(async () => {
      prisma = createPrismaClient(TEST_DATABASE_URL);
      await seedCore(prisma);
      app = await bootApp(realModules);
    });
    afterAll(async () => {
      await app.close();
      await prisma.$disconnect();
    });

    const menu = async (roles: string[]) => {
      const { agent } = await loginAs(app, await createUser(prisma, roles));
      const res = await agent.get('/api/menu').expect(200);
      return res.body.items as {
        id: string;
        enabled: boolean;
        comingSoon: boolean;
        row: string;
        order: number;
      }[];
    };
    const admin = async () => loginAs(app, await createUser(prisma, ['agent', 'admin']));

    describe('inscription au démarrage (EF-60, EF-61, AD-04)', () => {
      it('inscrit chaque module trouvé ; Accueil et Administration sont du noyau et actifs', async () => {
        const rows = await prisma.module.findMany({ where: { code: { in: ids } } });
        expect(rows).toHaveLength(ids.length);
        expect(rows.every((r) => r.installed)).toBe(true);
        expect(
          rows
            .filter((r) => r.core)
            .map((r) => r.code)
            .sort(),
        ).toEqual(['admin', 'home']);
        expect(rows.filter((r) => r.core).every((r) => r.enabled)).toBe(true);
      });

      it('les emplacements « bientôt disponible » sont désactivés ; l’administration est réservée aux administrateurs', async () => {
        const row = (code: string) =>
          prisma.module.findUniqueOrThrow({
            where: { code },
            include: { audience: { include: { role: true } } },
          });
        expect((await row('assistant')).enabled).toBe(false);
        expect((await row('admin')).audience.map((a) => a.role.code)).toEqual(['admin']);
        expect((await row('rooms')).audience.map((a) => a.role.code).sort()).toEqual([
          'admin',
          'agent',
          'contributor',
          'editor',
        ]);
      });

      it('une nouvelle inscription ne touche ni à l’activation ni aux rôles destinataires déjà choisis', async () => {
        await prisma.module.update({ where: { code: 'tools' }, data: { enabled: false } });
        await app.get(ModuleRegistryService).sync();
        expect((await prisma.module.findUniqueOrThrow({ where: { code: 'tools' } })).enabled).toBe(
          false,
        );
        await prisma.module.update({ where: { code: 'tools' }, data: { enabled: true } });
        app.get(ModuleRegistryService).invalidate();
      });

      it('les permissions par défaut ne sont accordées qu’une fois : un retrait par l’administrateur est respecté', async () => {
        const editor = await prisma.role.findUniqueOrThrow({ where: { code: 'editor' } });
        const where = { roleId_permission: { roleId: editor.id, permission: 'news.publish' } };
        expect(await prisma.rolePermission.findUnique({ where })).not.toBeNull();
        await prisma.rolePermission.delete({ where });
        await app.get(ModuleRegistryService).sync();
        expect(await prisma.rolePermission.findUnique({ where })).toBeNull();
        await prisma.rolePermission.create({
          data: { roleId: editor.id, permission: 'news.publish' },
        });
      });

      it('un module dont le code a disparu reste en base mais devient indisponible', async () => {
        const without = realModules.filter((m) => m.manifest.id !== 'support');
        const other = await bootApp(without);
        expect(
          (await prisma.module.findUniqueOrThrow({ where: { code: 'support' } })).installed,
        ).toBe(false);
        await other.close();
        await app.get(ModuleRegistryService).sync();
        expect(
          (await prisma.module.findUniqueOrThrow({ where: { code: 'support' } })).installed,
        ).toBe(true);
      });

      it('refuse de démarrer si le noyau ne satisfait pas la version minimale d’un module (EM-06)', async () => {
        const bad = {
          ...realModules[0]!,
          manifest: { ...realModules[0]!.manifest, id: 'trop-recent', minCoreVersion: '9.0.0' },
        };
        await expect(bootApp([bad])).rejects.toThrow(/exige le noyau 9.0.0/);
      });
    });

    describe('menu dynamique GET /api/menu (EF-03)', () => {
      it('sans connexion : le menu du visiteur, sans Administration (AD-11)', async () => {
        const res = await request(app.getHttpServer()).get('/api/menu').expect(200);
        const ids = (res.body.items as { id: string }[]).map((i) => i.id);
        expect(ids).toEqual(expect.arrayContaining(['home', 'news', 'documents']));
        expect(ids).not.toContain('admin');
      });

      it('un agent voit les pages principales et les emplacements complémentaires qui le concernent, sans Administration', async () => {
        const items = await menu(['agent']);
        const idsOf = items.map((i) => i.id);
        expect(idsOf).toEqual(
          expect.arrayContaining([
            'home',
            'news',
            'documents',
            'tools',
            'applications',
            'directory',
            'rooms',
            'support',
            'training',
            'assistant',
            'media',
            'contacts',
            'documentation',
            'statistics',
          ]),
        );
        expect(idsOf).not.toContain('admin');
      });

      it('l’éditeur et l’administrateur voient aussi « Réservation de salles » ; l’administrateur voit tout', async () => {
        expect((await menu(['editor'])).map((i) => i.id)).toContain('rooms');
        expect((await menu(['agent', 'admin'])).map((i) => i.id)).toEqual(
          expect.arrayContaining(ids),
        );
      });

      it('les modules « bientôt disponible » sont affichés mais désactivés ; les autres sont actifs', async () => {
        const items = await menu(['agent', 'admin']);
        expect(items.find((i) => i.id === 'assistant')).toMatchObject({
          enabled: false,
          comingSoon: true,
          row: 'complementary',
        });
        expect(items.find((i) => i.id === 'news')).toMatchObject({
          enabled: true,
          comingSoon: false,
          row: 'main',
        });
      });

      it('les onglets sont ordonnés comme dans la maquette : 7 en bas, 8 en haut', async () => {
        const items = await menu(['agent', 'admin']);
        const of = (row: string) => items.filter((i) => i.row === row).map((i) => i.id);
        expect(of('main')).toEqual([
          'home',
          'news',
          'documents',
          'tools',
          'applications',
          'admin',
          'contacts',
        ]);
        expect(of('complementary')).toEqual([
          'directory',
          'support',
          'rooms',
          'training',
          'assistant',
          'media',
          'statistics',
          'documentation',
        ]);
      });

      it('un module désactivé disparaît du menu, et revient à la réactivation, sans redémarrage (EM-02)', async () => {
        const { agent, csrf } = await admin();
        await agent
          .patch('/api/admin/modules/applications')
          .set('X-CSRF-Token', csrf)
          .send({ enabled: false })
          .expect(200);
        expect((await menu(['agent'])).map((i) => i.id)).not.toContain('applications');
        await agent
          .patch('/api/admin/modules/applications')
          .set('X-CSRF-Token', csrf)
          .send({ enabled: true })
          .expect(200);
        expect((await menu(['agent'])).map((i) => i.id)).toContain('applications');
      });
    });

    describe('administration des modules (EF-60, EF-61)', () => {
      it('réservée aux détenteurs de core.modules.manage', async () => {
        const { agent, csrf } = await loginAs(app, await createUser(prisma, ['agent', 'editor']));
        await agent.get('/api/admin/modules').expect(403);
        await agent
          .patch('/api/admin/modules/news')
          .set('X-CSRF-Token', csrf)
          .send({ enabled: false })
          .expect(403);
      });

      it('liste les modules avec version, description, rôles destinataires et activation', async () => {
        const { agent } = await admin();
        const res = await agent.get('/api/admin/modules').expect(200);
        expect(res.body.items.find((m: { id: string }) => m.id === 'news')).toMatchObject({
          name: 'Actualités et annonces',
          version: '0.3.0',
          enabled: true,
          core: false,
          audience: [],
        });
      });

      it('refuse de désactiver un module du noyau, d’activer un emplacement sans code, ou un rôle inconnu', async () => {
        const { agent, csrf } = await admin();
        const patch = (id: string, body: object) =>
          agent.patch(`/api/admin/modules/${id}`).set('X-CSRF-Token', csrf).send(body);
        expect((await patch('home', { enabled: false })).status).toBe(409);
        expect((await patch('admin', { enabled: false })).status).toBe(409);
        expect((await patch('assistant', { enabled: true })).status).toBe(409);
        expect((await patch('news', { audience: ['inexistant'] })).status).toBe(400);
        expect((await patch('news', {})).status).toBe(400);
        expect((await patch('inexistant', { enabled: false })).status).toBe(404);
      });

      it('exige le jeton CSRF', async () => {
        const { agent } = await admin();
        await agent.patch('/api/admin/modules/news').send({ enabled: false }).expect(403);
      });

      it('change les rôles destinataires et trace l’action au journal d’audit', async () => {
        const adminUser = await createUser(prisma, ['agent', 'admin']);
        const { agent, csrf } = await loginAs(app, adminUser);
        await agent
          .patch('/api/admin/modules/support')
          .set('X-CSRF-Token', csrf)
          .send({ audience: ['editor'] })
          .expect(200);
        expect((await menu(['agent'])).map((i) => i.id)).not.toContain('support');
        expect((await menu(['editor'])).map((i) => i.id)).toContain('support');
        await agent
          .patch('/api/admin/modules/support')
          .set('X-CSRF-Token', csrf)
          .send({ audience: [] })
          .expect(200);
        const log = await prisma.auditLog.findMany({
          where: { userId: adminUser.id, action: 'module.audience_changed' },
        });
        expect(log).toHaveLength(2);
      });

      it('trace l’activation et la désactivation', async () => {
        const adminUser = await createUser(prisma, ['agent', 'admin']);
        const { agent, csrf } = await loginAs(app, adminUser);
        await agent
          .patch('/api/admin/modules/documents')
          .set('X-CSRF-Token', csrf)
          .send({ enabled: false })
          .expect(200);
        await agent
          .patch('/api/admin/modules/documents')
          .set('X-CSRF-Token', csrf)
          .send({ enabled: true })
          .expect(200);
        const actions = (
          await prisma.auditLog.findMany({
            where: { userId: adminUser.id, objectId: 'documents' },
            orderBy: { occurredAt: 'asc' },
          })
        ).map((a) => a.action);
        expect(actions).toEqual(['module.disabled', 'module.enabled']);
      });
    });

    describe('test d’ablation (EM-03)', () => {
      it.each(ids)('l’application démarre et fonctionne sans le module « %s »', async (removed) => {
        const rest = await discoverModules({ exclude: [removed] });
        expect(rest.map((m) => m.manifest.id)).not.toContain(removed);
        const other = await bootApp(rest);
        try {
          await request(other.getHttpServer()).get('/api/health').expect(200);
          const { agent } = await loginAs(other, await createUser(prisma, ['agent', 'admin']));
          const items = (await agent.get('/api/menu').expect(200)).body.items as { id: string }[];
          expect(items.map((i) => i.id)).not.toContain(removed);
          expect(items.map((i) => i.id).sort()).toEqual(ids.filter((i) => i !== removed).sort());
        } finally {
          await other.close();
          await app.get(ModuleRegistryService).sync();
        }
      });
    });
  },
);
