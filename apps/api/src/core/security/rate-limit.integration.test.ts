import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../database/prisma-client.js';
import { seedCore } from '../database/seed-core.js';
import { discoverModules } from '../modules/discovery.js';
import { bootApp, TEST_DATABASE_URL } from '../../testing/helpers.js';
import { RateLimiter } from './rate-limit.js';

describe('RateLimiter (ES-08)', () => {
  const rule = { name: 'x', max: 2, windowSeconds: 10 };
  it('laisse passer jusqu’à la limite, puis refuse avec un délai, puis repart avec la fenêtre suivante', () => {
    const l = new RateLimiter();
    expect(l.hit('k', rule, 1000)).toBeNull();
    expect(l.hit('k', rule, 2000)).toBeNull();
    expect(l.hit('k', rule, 3000)).toMatchObject({ retryAfter: 8, first: true });
    expect(l.hit('k', rule, 4000)).toMatchObject({ first: false });
    expect(l.hit('other', rule, 4000)).toBeNull();
    expect(l.hit('k', rule, 11_001)).toBeNull();
  });
});

describe.skipIf(!TEST_DATABASE_URL)('Limitation de débit sur la connexion (ES-08)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const saved = process.env.RATE_LIMIT_FACTOR;

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp(await discoverModules());
    process.env.RATE_LIMIT_FACTOR = '0.025'; // 200 × 0,025 = 5 tentatives pour ce test
    app.get(RateLimiter).reset();
  });
  afterAll(async () => {
    if (saved === undefined) delete process.env.RATE_LIMIT_FACTOR;
    else process.env.RATE_LIMIT_FACTOR = saved;
    await app?.close();
    await prisma?.$disconnect();
  });

  it('refuse (429, Retry-After) au-delà de la limite de tentatives de connexion par adresse, et le journalise une fois', async () => {
    const http = app.getHttpServer();
    const before = await prisma.auditLog.count({ where: { action: 'security.rate_limited' } });
    for (let i = 0; i < 5; i++) {
      const res = await request(http)
        .post('/api/auth/login')
        .send({ identifier: 'inconnu', password: 'x' });
      expect(res.status).toBe(401);
    }
    const blocked = await request(http)
      .post('/api/auth/login')
      .send({ identifier: 'inconnu', password: 'x' });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.body.message).toMatch(/Trop de requêtes/);
    await request(http)
      .post('/api/auth/login')
      .send({ identifier: 'inconnu', password: 'x' })
      .expect(429);
    const entries = await prisma.auditLog.count({ where: { action: 'security.rate_limited' } });
    expect(entries - before).toBe(1);
  });
});
