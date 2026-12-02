import { randomUUID } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { CONFIG, type AppConfig } from '../config/config.js';
import { JobQueue } from './job-queue.service.js';

/** Exécuteur de la file : relève la file à intervalle régulier, dans le processus de l'API (AD-05). */
@Injectable()
export class JobRunner implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Jobs');
  private readonly workerId = `api-${randomUUID().slice(0, 8)}`;
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private readonly recurring = new Map<string, { everyMs: number; lastRun: number }>();

  constructor(
    @Inject(JobQueue) private readonly queue: JobQueue,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  /** Planifie une tâche récurrente : une seule instance en attente ou en cours à la fois. */
  every(type: string, everyMs: number): void {
    this.recurring.set(type, { everyMs, lastRun: 0 });
  }

  onApplicationBootstrap() {
    if (!this.config.jobsEnabled) return;
    this.timer = setInterval(() => void this.tick(), this.config.jobsPollMs);
    this.timer.unref();
  }

  async onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    await this.running;
  }

  /** Un tour : met en file les tâches récurrentes échues, puis exécute les tâches prêtes. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = (async () => {
      try {
        const now = Date.now();
        for (const [type, state] of this.recurring) {
          if (now - state.lastRun >= state.everyMs) {
            state.lastRun = now;
            await this.queue.enqueueUnique(type);
          }
        }
        await this.queue.drain(this.workerId, 50);
      } catch (e) {
        this.log.error(
          `Relevé de la file en échec : ${e instanceof Error ? e.message : String(e)}`,
        );
      } finally {
        this.running = undefined;
      }
    })();
    await this.running;
  }
}
