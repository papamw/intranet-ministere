import { Inject, Injectable, Logger } from '@nestjs/common';
import { PRISMA } from '../database/database.module.js';
import type { PrismaClient } from '../database/prisma-client.js';

export interface JobRecord {
  id: string;
  type: string;
  payload: unknown;
  attempts: number;
  maxAttempts: number;
}
/** Gestionnaire d'un type de tâche ; la charge utile est typée par celui qui l'inscrit. */
export type JobHandler<P = unknown> = (payload: P, job: JobRecord) => Promise<void>;

const STALE_LOCK_MINUTES = 5;
/** Un type de tâche sans gestionnaire (module retiré du code) est repoussé, sans compter une tentative. */
const UNHANDLED_DELAY_MS = 10 * 60_000;
const backoffMs = (attempt: number) => Math.min(2 ** attempt * 10_000, 3_600_000);

/**
 * File de tâches durable dans PostgreSQL (AD-05) : analyse antivirus, indexation, archivage, diffusion de
 * notifications… Les tâches survivent à un redémarrage ; la réservation par `FOR UPDATE SKIP LOCKED` garantit
 * qu'un seul exécuteur prend une tâche donnée. Les modules y inscrivent leurs gestionnaires, préfixés de leur nom.
 */
@Injectable()
export class JobQueue {
  private readonly log = new Logger('Jobs');
  private readonly handlers = new Map<string, JobHandler<unknown>>();

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  register<P = unknown>(type: string, handler: JobHandler<P>): void {
    if (this.handlers.has(type))
      throw new Error(`Gestionnaire de tâche déjà inscrit : « ${type} ».`);
    this.handlers.set(type, handler as JobHandler<unknown>);
  }

  async enqueue(
    type: string,
    payload: unknown = {},
    options: { runAt?: Date; maxAttempts?: number } = {},
  ) {
    return this.prisma.job.create({
      data: {
        type,
        payload: payload as never,
        runAt: options.runAt,
        maxAttempts: options.maxAttempts,
      },
    });
  }

  /** Ajoute la tâche seulement s'il n'y en a pas déjà une en attente ou en cours du même type (tâches récurrentes). */
  async enqueueUnique(type: string, payload: unknown = {}): Promise<boolean> {
    const inserted = await this.prisma.$executeRaw`
      INSERT INTO jobs (id, type, payload, status, attempts, max_attempts, run_at, created_at, updated_at)
      SELECT gen_random_uuid(), ${type}, ${JSON.stringify(payload)}::jsonb, 'pending', 0, 3, now(), now(), now()
      WHERE NOT EXISTS (SELECT 1 FROM jobs WHERE type = ${type} AND status IN ('pending', 'running'))`;
    return inserted > 0;
  }

  /** Réserve la prochaine tâche prête ; relance d'abord celles dont l'exécuteur a disparu. */
  private async claim(workerId: string): Promise<JobRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        UPDATE jobs SET status = CASE WHEN attempts >= max_attempts THEN 'failed'::"JobStatus" ELSE 'pending'::"JobStatus" END,
                        locked_at = NULL, locked_by = NULL, updated_at = now(),
                        last_error = COALESCE(last_error, 'exécuteur interrompu')
        WHERE status = 'running' AND locked_at < now() - make_interval(mins => ${STALE_LOCK_MINUTES})`;
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM jobs WHERE status = 'pending' AND run_at <= now()
        ORDER BY run_at, created_at LIMIT 1 FOR UPDATE SKIP LOCKED`;
      const id = rows[0]?.id;
      if (!id) return null;
      const job = await tx.job.update({
        where: { id },
        data: {
          status: 'running',
          lockedBy: workerId,
          lockedAt: new Date(),
          attempts: { increment: 1 },
        },
      });
      return {
        id: job.id,
        type: job.type,
        payload: job.payload,
        attempts: job.attempts,
        maxAttempts: job.maxAttempts,
      };
    });
  }

  /** Exécute une tâche prête ; renvoie faux quand la file est vide. */
  async runOnce(workerId = 'worker'): Promise<boolean> {
    const job = await this.claim(workerId);
    if (!job) return false;

    const handler = this.handlers.get(job.type);
    if (!handler) {
      this.log.warn(`Aucun gestionnaire pour « ${job.type} » : tâche repoussée.`);
      await this.prisma.job.update({
        where: { id: job.id },
        data: {
          status: 'pending',
          lockedAt: null,
          lockedBy: null,
          attempts: { decrement: 1 },
          runAt: new Date(Date.now() + UNHANDLED_DELAY_MS),
          lastError: 'aucun gestionnaire installé',
        },
      });
      return true;
    }

    try {
      await handler(job.payload, job);
      await this.prisma.job.update({
        where: { id: job.id },
        data: {
          status: 'done',
          finishedAt: new Date(),
          lockedAt: null,
          lockedBy: null,
          lastError: null,
        },
      });
    } catch (e) {
      const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
      const exhausted = job.attempts >= job.maxAttempts;
      this.log.error(
        `Tâche « ${job.type} » en échec (${job.attempts}/${job.maxAttempts}) : ${message}`,
      );
      await this.prisma.job.update({
        where: { id: job.id },
        data: exhausted
          ? {
              status: 'failed',
              finishedAt: new Date(),
              lockedAt: null,
              lockedBy: null,
              lastError: message,
            }
          : {
              status: 'pending',
              lockedAt: null,
              lockedBy: null,
              lastError: message,
              runAt: new Date(Date.now() + backoffMs(job.attempts)),
            },
      });
    }
    return true;
  }

  /** Exécute toutes les tâches prêtes (utile aux tests) ; renvoie leur nombre. */
  async drain(workerId = 'worker', limit = 1000): Promise<number> {
    let n = 0;
    while (n < limit && (await this.runOnce(workerId))) n++;
    return n;
  }
}
