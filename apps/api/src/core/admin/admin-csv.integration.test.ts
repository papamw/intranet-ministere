import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';
import { createPrismaClient, type PrismaClient } from '../database/prisma-client.js';
import { seedCore } from '../database/seed-core.js';
import { discoverModules } from '../modules/discovery.js';
import { parseCsv } from './csv.js';
import { MAX_IMPORT_ROWS } from './users-import.controller.js';

describe.skipIf(!TEST_DATABASE_URL)(
  'administration : import CSV et export du journal (EF-62, EF-64)',
  () => {
    let app: INestApplication;
    let prisma: PrismaClient;
    let admin: Awaited<ReturnType<typeof loginAs>>;
    let agent: Awaited<ReturnType<typeof loginAs>>;
    const tag = randomUUID().slice(0, 8);

    const post = (s: typeof admin, path: string, body: object) =>
      s.agent.post(`/api/admin/users/import${path}`).set('x-csrf-token', s.csrf).send(body);
    const row = (n: number, extra: Partial<Record<string, string>> = {}) => {
      const r = {
        matricule: `I-${tag}-${n}`,
        prenom: 'Awa',
        nom: `IMPORT${n}`,
        courriel: `import-${tag}-${n}@example.test`,
        direction: 'DR',
        roles: 'agent',
        ...extra,
      };
      return `${r.matricule};${r.prenom};${r.nom};${r.courriel};${r.direction};${r.roles}`;
    };
    const file = (...lines: string[]) =>
      ['matricule;prénom;nom;courriel;direction;rôles', ...lines].join('\n');

    beforeAll(async () => {
      prisma = createPrismaClient(TEST_DATABASE_URL);
      await seedCore(prisma);
      app = await bootApp(await discoverModules());
      admin = await loginAs(app, await createUser(prisma, ['agent', 'admin']));
      agent = await loginAs(app, await createUser(prisma, ['agent']));
    });
    afterAll(async () => {
      // Le journal d'audit est en ajout seul : les comptes importés y sont référencés et restent en base de test.
      await app?.close();
      await prisma?.$disconnect();
    });

    describe('import des utilisateurs', () => {
      it('est réservé à l’administrateur', async () => {
        await post(agent, '/preview', { csv: file(row(1)) }).expect(403);
        await post(agent, '', { csv: file(row(1)) }).expect(403);
        await agent.agent.get('/api/admin/users/import/template').expect(403);
        await request(app.getHttpServer()).post('/api/admin/users/import').send({}).expect(401);
      });

      it('fournit un modèle de fichier que l’aperçu accepte', async () => {
        const res = await admin.agent.get('/api/admin/users/import/template').expect(200);
        expect(res.headers['content-disposition']).toContain('attachment');
        expect(res.text.startsWith('\uFEFF')).toBe(true);
        expect(parseCsv(res.text)[0]).toEqual([
          'matricule',
          'prenom',
          'nom',
          'courriel',
          'direction',
          'roles',
        ]);
      });

      it('aperçu : montre les lignes valides sans rien créer', async () => {
        const res = await post(admin, '/preview', {
          csv: file(row(1), row(2, { direction: '' })),
        }).expect(200);
        expect(res.body).toMatchObject({ valid: true, count: 2, errors: [] });
        expect(res.body.rows[0]).toMatchObject({ employeeNumber: `I-${tag}-1`, roles: ['agent'] });
        expect(
          await prisma.user.count({ where: { employeeNumber: { startsWith: `I-${tag}` } } }),
        ).toBe(0);
      });

      it('liste toutes les erreurs ligne par ligne : doublons, direction et rôle inconnus, courriel invalide', async () => {
        const csv = file(
          row(1),
          row(2, { matricule: `I-${tag}-1` }),
          row(3, { direction: 'NEXISTEPAS' }),
          row(4, { roles: 'agent|sorcier' }),
          row(5, { courriel: 'pas-un-courriel' }),
          row(6, { roles: 'visitor' }),
          row(7, { courriel: `import-${tag}-1@example.test` }),
        );
        const res = await post(admin, '/preview', { csv }).expect(200);
        expect(res.body.valid).toBe(false);
        const text = (line: number) =>
          res.body.errors
            .filter((e: { line: number }) => e.line === line)
            .map((e: { message: string }) => e.message)
            .join(' | ');
        expect(text(3)).toContain('matricule déjà présent à la ligne 2');
        expect(text(4)).toContain('direction inconnue');
        expect(text(5)).toContain('rôle inconnu');
        expect(text(6)).toContain('courriel invalide');
        expect(text(7)).toContain('visiteur');
        expect(text(8)).toContain('courriel déjà présent à la ligne 2');
      });

      it('tout ou rien : une ligne invalide empêche toute création', async () => {
        const res = await post(admin, '', {
          csv: file(row(10), row(11, { direction: 'NEXISTEPAS' })),
        }).expect(400);
        expect(res.body.message).toContain('aucun compte n’a été créé');
        expect(
          await prisma.user.count({ where: { employeeNumber: { startsWith: `I-${tag}` } } }),
        ).toBe(0);
      });

      it('crée les comptes : mot de passe provisoire à changer, direction et rôles posés, tout tracé, aucun secret au journal', async () => {
        const csv = file(
          row(20),
          row(21, { roles: 'agent|contributor' }),
          row(22, { direction: '' }),
        );
        const res = await post(admin, '', { csv }).expect(201);
        expect(res.body.count).toBe(3);
        expect(res.body.accounts[0].provisionalPassword.length).toBeGreaterThan(10);
        const users = await prisma.user.findMany({
          where: { employeeNumber: { startsWith: `I-${tag}-2` } },
          include: { roles: { include: { role: true } }, department: true },
          orderBy: { employeeNumber: 'asc' },
        });
        expect(users).toHaveLength(3);
        expect(users.every((u) => u.mustChangePassword)).toBe(true);
        expect(users[0]!.department?.code).toBe('DR');
        expect(users[1]!.roles.map((r) => r.role.code).sort()).toEqual(['agent', 'contributor']);
        expect(users[2]!.department).toBeNull();

        // Le mot de passe provisoire fonctionne, et le journal n'en contient aucun.
        const login = request.agent(app.getHttpServer());
        await login
          .post('/api/auth/login')
          .send({ identifier: `I-${tag}-20`, password: res.body.accounts[0].provisionalPassword })
          .expect(200);
        const logs = await prisma.auditLog.findMany({
          where: { action: { in: ['user.created', 'user.imported'] } },
        });
        for (const p of res.body.accounts)
          expect(JSON.stringify(logs)).not.toContain(p.provisionalPassword);
        expect(logs.some((l) => l.action === 'user.imported')).toBe(true);

        // Rejouer le même fichier : tous les comptes existent maintenant.
        const again = await post(admin, '/preview', { csv }).expect(200);
        expect(again.body.valid).toBe(false);
        expect(again.body.errors[0].message).toContain('déjà utilisé');
      });

      it('accepte le séparateur virgule, les guillemets et un BOM ; refuse un fichier trop grand ou mal formé', async () => {
        const csv = `\uFEFFMatricule,Prénom,Nom,Courriel\n"I-${tag}-30","Awa","DIOP, Fils","import-${tag}-30@example.test"`;
        const res = await post(admin, '/preview', { csv }).expect(200);
        expect(res.body).toMatchObject({ valid: true, count: 1 });
        expect(res.body.rows[0].lastName).toBe('DIOP, Fils');
        const many = file(...Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => row(100 + i)));
        expect(
          (await post(admin, '/preview', { csv: many }).expect(200)).body.errors[0].message,
        ).toContain('Au plus');
        expect(
          (await post(admin, '/preview', { csv: 'matricule;nom\n1;2' }).expect(200)).body.errors[0]
            .message,
        ).toContain('Colonne manquante');
        expect((await post(admin, '/preview', { csv: 'a;"b' }).expect(200)).body.valid).toBe(false);
        await post(admin, '/preview', { csv: '' }).expect(400);
      });
    });

    describe('export du journal d’audit', () => {
      it('est réservé à l’administrateur', async () => {
        await agent.agent.get('/api/admin/audit/export').expect(403);
        await request(app.getHttpServer()).get('/api/admin/audit/export').expect(401);
      });

      it('exporte le journal filtré en CSV, trace l’export, et neutralise les formules', async () => {
        const marker = `=HYPERLINK("x")${tag}`;
        await prisma.auditLog.create({
          data: { action: `test.export.${tag}`, objectType: 'test', details: { note: marker } },
        });
        const res = await admin.agent
          .get(`/api/admin/audit/export?action=test.export.${tag}`)
          .expect(200);
        expect(res.headers['content-type']).toContain('text/csv');
        expect(res.headers['content-disposition']).toMatch(
          /attachment; filename="journal-audit-\d{4}-\d{2}-\d{2}\.csv"/,
        );
        const rows = parseCsv(res.text);
        expect(rows[0]).toEqual([
          'Date',
          'Matricule',
          'Utilisateur',
          'Action',
          'Objet',
          'Identifiant de l’objet',
          'Adresse IP',
          'Détails',
        ]);
        expect(rows).toHaveLength(2);
        expect(rows[1]![3]).toBe(`test.export.${tag}`);
        // Les détails sont du JSON (qui commence par « { ») ; une cellule dangereuse est neutralisée.
        expect(rows[1]![7]).toContain(tag);
        await prisma.auditLog.create({
          data: { action: `test.export.${tag}`, objectType: `=cmd|${tag}` },
        });
        const second = parseCsv(
          (await admin.agent.get(`/api/admin/audit/export?action=test.export.${tag}`).expect(200))
            .text,
        );
        expect(second.some((r) => r[4] === `'=cmd|${tag}`)).toBe(true);

        const trace = await prisma.auditLog.findFirst({
          where: { action: 'audit.exported' },
          orderBy: { occurredAt: 'desc' },
        });
        expect(trace?.details).toMatchObject({ rows: expect.any(Number) });
      });

      it('applique les filtres de dates et d’utilisateur, et refuse des paramètres invalides', async () => {
        await prisma.auditLog.create({ data: { action: `test.range.${tag}` } });
        const none = parseCsv(
          (
            await admin.agent
              .get(`/api/admin/audit/export?action=test.range.${tag}&to=2000-01-01`)
              .expect(200)
          ).text,
        );
        expect(none).toHaveLength(1);
        await admin.agent.get('/api/admin/audit/export?from=pas-une-date').expect(400);
        await admin.agent.get('/api/admin/audit/export?userId=pas-un-uuid').expect(400);
      });
    });
  },
);
