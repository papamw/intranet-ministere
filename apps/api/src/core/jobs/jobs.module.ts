import { Global, Module } from '@nestjs/common';
import { JobQueue } from './job-queue.service.js';
import { JobRunner } from './job-runner.service.js';

/** File de tâches durable (AD-05), disponible pour le noyau et les modules. */
@Global()
@Module({ providers: [JobQueue, JobRunner], exports: [JobQueue, JobRunner] })
export class JobsModule {}
