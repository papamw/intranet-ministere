import { createPrismaClient } from '../src/core/database/prisma-client.js';
import { seedCore } from '../src/core/database/seed-core.js';

const prisma = createPrismaClient();
try {
  await seedCore(prisma);
  console.log('Seed du noyau : rôles, permissions, directions, paramètres.');
} finally {
  await prisma.$disconnect();
}
