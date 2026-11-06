import { defineConfig } from 'prisma/config';

// L'adresse de la base vient de l'environnement (ES-10) ; jamais écrite dans le dépôt.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  datasource: { url: process.env.DATABASE_URL ?? 'postgresql://unset:unset@localhost:5432/unset' },
});
