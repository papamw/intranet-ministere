import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../app.setup.js';
import { PasswordService } from '../core/auth/password.service.js';
import type { PrismaClient } from '../core/database/prisma-client.js';
import type { DiscoveredModule } from '../core/modules/discovery.js';

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const PASSWORD = 'Un-bon-mot-de-passe-12';

export interface BootOptions {
  /** Contrôleurs de test ajoutés à l'application. */
  controllers?: Type<unknown>[];
  /** Fournisseurs remplacés (l'analyseur antivirus, par exemple). */
  overrides?: { provide: unknown; useValue: unknown }[];
}

/** Démarre l'application complète (noyau + modules donnés) sur la base de test. */
export async function bootApp(
  discovered: DiscoveredModule[],
  options: BootOptions = {},
): Promise<INestApplication> {
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  // Stockage des fichiers dans un dossier jetable, propre à chaque application de test.
  process.env.FILES_DIR ??= mkdtempSync(join(tmpdir(), 'intranet-files-'));
  let builder = Test.createTestingModule({
    imports: [AppModule.forRoot(discovered)],
    controllers: options.controllers ?? [],
  });
  for (const o of options.overrides ?? []) {
    builder = builder.overrideProvider(o.provide).useValue(o.useValue);
  }
  const mod = await builder.compile();
  const app = mod.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}

const passwords = new PasswordService();

export async function createUser(prisma: PrismaClient, roles: string[] = ['agent']) {
  const n = randomUUID();
  const found = await prisma.role.findMany({ where: { code: { in: roles } } });
  return prisma.user.create({
    data: {
      employeeNumber: `M-${n}`,
      firstName: 'Awa',
      lastName: 'DIOP',
      email: `${n}@example.test`,
      passwordHash: await passwords.hash(PASSWORD),
      mustChangePassword: false,
      roles: { create: found.map((r) => ({ roleId: r.id })) },
    },
  });
}

/** Connecte un utilisateur ; renvoie un agent HTTP qui garde le cookie, et le jeton CSRF. */
export async function loginAs(app: INestApplication, user: { employeeNumber: string }) {
  const agent = request.agent(app.getHttpServer());
  const res = await agent
    .post('/api/auth/login')
    .send({ identifier: user.employeeNumber, password: PASSWORD });
  if (res.status !== 200) throw new Error(`Connexion impossible (${res.status})`);
  return { agent, csrf: res.body.csrfToken as string };
}
