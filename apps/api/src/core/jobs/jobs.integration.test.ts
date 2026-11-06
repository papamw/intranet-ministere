import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { bootApp, TEST_DATABASE_URL } from '../../testing/helpers.js';
import { createPrismaClient, type PrismaClient } from '../database/prisma-client.js';
import { seedCore } from '../database/seed-core.js';
import { JobQueue } from './job-queue.service.js';
import { JobRunner } from './job-runner.service.js';

describe.skipIf(!TEST_DATABASE_URL)('file de tâches durable (AD-05)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let queue: JobQueue;

  const type = () => `zz.test.${randomUUID()}`;
  const job = (id: string) => prisma.job.findUniqueOrThrow({ where: { id } });
  const makeReady = (id: string) =>
    prisma.job.update({ where: { id }, data: { runAt: new Date(Date.now() - 1000) } });

  beforeAll(async () => {
    prisma = createPrismaClient(TEST_DATABASE_URL);
    await seedCore(prisma);
    app = await bootApp([]);
    queue = app.get(JobQueue);
    await prisma.job.deleteMany({});
  });
  afterAll(async () => {
    await prisma.job.deleteMany({ where: { type: { startsWith: 'zz.test.' } } });
    await app.close();
    await prisma.$disconnect();
  });

  it('exécute une tâche avec sa charge utile et la marque terminée', async () => {
    const t = type();
    const handler = vi.fn(async () => undefined);
    queue.register(t, handler);
    const { id } = await queue.enqueue(t, { hello: 'monde' });
    expect(await queue.runOnce()).toBe(true);
    expect(handler).toHaveBeenCalledWith(
      { hello: 'monde' },
      expect.objectContaining({ id, type: t, attempts: 1 }),
    );
    expect(await job(id)).toMatchObject({
      status: 'done',
      attempts: 1,
      lastError: null,
      lockedBy: null,
    });
    expect((await job(id)).finishedAt).toBeInstanceOf(Date);
  });

  it('renvoie faux quand la file est vide', async () => {
    await prisma.job.deleteMany({});
    expect(await queue.runOnce()).toBe(false);
  });

  it('ne prend pas une tâche dont l’heure n’est pas venue, et respecte l’ordre', async () => {
    const [first, later] = [type(), type()];
    const seen: string[] = [];
    queue.register(first, async () => void seen.push('first'));
    queue.register(later, async () => void seen.push('later'));
    const future = await queue.enqueue(later, {}, { runAt: new Date(Date.now() + 3_600_000) });
    await queue.enqueue(first);
    expect(await queue.drain()).toBe(1);
    expect(seen).toEqual(['first']);
    expect((await job(future.id)).status).toBe('pending');
  });

  it('relance une tâche en échec avec un délai croissant, puis la mène à bien', async () => {
    const t = type();
    let calls = 0;
    queue.register(t, async () => {
      if (++calls === 1) throw new Error('panne passagère');
    });
    const { id } = await queue.enqueue(t);
    await queue.runOnce();
    const failed = await job(id);
    expect(failed).toMatchObject({ status: 'pending', attempts: 1, lastError: 'panne passagère' });
    expect(failed.runAt.getTime()).toBeGreaterThan(Date.now() + 15_000); // reprise différée (délai croissant)
    expect(await queue.runOnce()).toBe(false); // pas encore l'heure

    await makeReady(id);
    await queue.runOnce();
    expect(await job(id)).toMatchObject({ status: 'done', attempts: 2, lastError: null });
  });

  it('abandonne après le nombre maximal de tentatives, en gardant la dernière erreur', async () => {
    const t = type();
    queue.register(t, async () => {
      throw new Error('toujours en panne');
    });
    const { id } = await queue.enqueue(t, {}, { maxAttempts: 2 });
    await queue.runOnce();
    await makeReady(id);
    await queue.runOnce();
    const done = await job(id);
    expect(done).toMatchObject({ status: 'failed', attempts: 2, lastError: 'toujours en panne' });
    expect(done.finishedAt).toBeInstanceOf(Date);
    await makeReady(id);
    expect(await queue.runOnce()).toBe(false); // une tâche abandonnée n'est plus reprise
  });

  it('repousse, sans compter de tentative, une tâche dont le gestionnaire n’est pas installé (module retiré)', async () => {
    const { id } = await queue.enqueue(type());
    await queue.runOnce();
    const parked = await job(id);
    expect(parked).toMatchObject({
      status: 'pending',
      attempts: 0,
      lastError: 'aucun gestionnaire installé',
    });
    expect(parked.runAt.getTime()).toBeGreaterThan(Date.now() + 5 * 60_000);
  });

  it('deux exécuteurs simultanés ne traitent jamais deux fois la même tâche', async () => {
    const t = type();
    const counts = new Map<string, number>();
    queue.register(t, async (payload: { n: number }) => {
      counts.set(String(payload.n), (counts.get(String(payload.n)) ?? 0) + 1);
      await new Promise((r) => setTimeout(r, 5));
    });
    await Promise.all(Array.from({ length: 20 }, (_, n) => queue.enqueue(t, { n })));
    await Promise.all(['w1', 'w2', 'w3', 'w4'].map((w) => queue.drain(w)));
    expect(counts.size).toBe(20);
    expect([...counts.values()].every((c) => c === 1)).toBe(true);
    expect(await prisma.job.count({ where: { type: t, status: 'done' } })).toBe(20);
  });

  it('reprend une tâche dont l’exécuteur a disparu, sauf si elle a épuisé ses tentatives', async () => {
    const t = type();
    const handler = vi.fn(async () => undefined);
    queue.register(t, handler);
    const old = new Date(Date.now() - 10 * 60_000);
    const crashed = await prisma.job.create({
      data: {
        type: t,
        status: 'running',
        lockedAt: old,
        lockedBy: 'mort',
        attempts: 1,
        maxAttempts: 3,
      },
    });
    const exhausted = await prisma.job.create({
      data: {
        type: t,
        status: 'running',
        lockedAt: old,
        lockedBy: 'mort',
        attempts: 3,
        maxAttempts: 3,
      },
    });
    await queue.drain();
    expect(handler).toHaveBeenCalledTimes(1);
    expect((await job(crashed.id)).status).toBe('done');
    expect(await job(exhausted.id)).toMatchObject({
      status: 'failed',
      lastError: 'exécuteur interrompu',
    });
  });

  it('enqueueUnique n’ajoute pas de doublon tant qu’une tâche du même type est en attente ou en cours', async () => {
    const t = type();
    queue.register(t, async () => undefined);
    expect(await queue.enqueueUnique(t)).toBe(true);
    expect(await queue.enqueueUnique(t)).toBe(false);
    await queue.drain();
    expect(await queue.enqueueUnique(t)).toBe(true);
  });

  it('planifie une tâche récurrente : une seule instance à la fois, exécutée à chaque échéance', async () => {
    const t = type();
    const runner = app.get(JobRunner);
    const handler = vi.fn(async () => undefined);
    queue.register(t, handler);
    runner.every(t, 1);
    await runner.tick();
    expect(handler).toHaveBeenCalledTimes(1);
    await new Promise((r) => setTimeout(r, 5));
    await runner.tick();
    expect(handler).toHaveBeenCalledTimes(2);
    expect(await prisma.job.count({ where: { type: t, status: 'pending' } })).toBe(0);
  });

  it('refuse d’inscrire deux fois le même type de tâche', () => {
    const t = type();
    queue.register(t, async () => undefined);
    expect(() => queue.register(t, async () => undefined)).toThrow(/déjà inscrit/);
  });
});
