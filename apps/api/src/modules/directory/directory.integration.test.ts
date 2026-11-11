import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../../core/database/prisma-client.js';
import { seedCore } from '../../core/database/seed-core.js';
import { discoverModules } from '../../core/modules/discovery.js';
import { bootApp, createUser, loginAs, TEST_DATABASE_URL } from '../../testing/helpers.js';

describe.skipIf(!TEST_DATABASE_URL)('Annuaire des agents (module d’essai)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let agent: Awaited<ReturnType<typeof loginAs>>;
  const tag = `Zq${Math.random().toString(36).slice(2, 7)}`;
  let deptId: string;

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules());
    agent = await loginAs(app, await createUser(prisma, ['agent']));
    const dept = await prisma.department.create({
      data: { code: `D-${tag}`, name: `Direction ${tag}` },
    });
    deptId = dept.id;
    const a = await createUser(prisma, ['agent']);
    await prisma.user.update({
      where: { id: a.id },
      data: { lastName: `${tag}ova`, firstName: 'Élodie', departmentId: deptId },
    });
    const gone = await createUser(prisma, ['agent']);
    await prisma.user.update({
      where: { id: gone.id },
      data: { lastName: `${tag}inactif`, active: false, departmentId: deptId },
    });
  });
  afterAll(async () => {
    // La direction de test ne doit pas survivre : d'autres suites comptent les directions.
    await prisma?.user.deleteMany({ where: { departmentId: deptId } });
    await prisma?.department.deleteMany({ where: { id: deptId } });
    await app?.close();
    await prisma?.$disconnect();
  });

  it('un visiteur n’y accède pas (données personnelles)', async () => {
    await request(app.getHttpServer()).get('/api/directory').expect(401);
    const res = await request(app.getHttpServer()).get(`/api/search?q=${tag}`).expect(200);
    expect(JSON.stringify(res.body)).not.toContain(tag + 'ova');
  });

  it('un agent cherche par nom sans tenir compte de la casse, et ne voit que le nécessaire', async () => {
    const res = await agent.agent.get(`/api/directory?q=${tag.toLowerCase()}OVA`).expect(200);
    expect(res.body.total).toBe(1);
    const entry = res.body.items[0];
    expect(Object.keys(entry).sort()).toEqual([
      'department',
      'email',
      'firstName',
      'id',
      'lastName',
    ]);
    expect(entry.department.name).toBe(`Direction ${tag}`);
  });

  it('les comptes désactivés n’apparaissent pas', async () => {
    const res = await agent.agent.get(`/api/directory?q=${tag}inactif`).expect(200);
    expect(res.body.total).toBe(0);
  });

  it('filtre par direction et liste les directions', async () => {
    const res = await agent.agent.get(`/api/directory?department=${deptId}`).expect(200);
    expect(res.body.total).toBe(1);
    const deps = await agent.agent.get('/api/directory/departments').expect(200);
    expect(deps.body.items.map((d: { id: string }) => d.id)).toContain(deptId);
  });

  it('refuse une requête invalide', async () => {
    await agent.agent.get('/api/directory?department=pas-un-uuid').expect(400);
  });

  it('apparaît dans la recherche globale pour un agent', async () => {
    const res = await agent.agent.get(`/api/search?q=${tag}`).expect(200);
    const group = res.body.groups.find((g: { type: string }) => g.type === 'directory');
    expect(group?.total).toBe(1);
  });
});
