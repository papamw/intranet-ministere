// Crée le premier compte administrateur (amorçage). Usage :
//   npm run create-admin -w @intranet/api -- <matricule> <courriel> <prénom> <nom> [code-direction]
// Mot de passe provisoire : variable ADMIN_PASSWORD, sinon généré et affiché une seule fois.
// L'administrateur devra le changer à sa première connexion (EF-02).
import { randomBytes } from 'node:crypto';
import { PasswordService } from '../src/core/auth/password.service.js';
import { createPrismaClient } from '../src/core/database/prisma-client.js';
import { seedCore } from '../src/core/database/seed-core.js';

const [employeeNumber, email, firstName, lastName, departmentCode = 'DSSI'] = process.argv.slice(2);
if (!employeeNumber || !email || !firstName || !lastName) {
  console.error('Usage : create-admin <matricule> <courriel> <prénom> <nom> [code-direction]');
  process.exit(1);
}

const prisma = createPrismaClient();
try {
  await seedCore(prisma);
  const exists = await prisma.user.findFirst({ where: { OR: [{ employeeNumber }, { email }] } });
  if (exists) throw new Error('Un compte existe déjà avec ce matricule ou ce courriel.');

  const generated = !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD ?? randomBytes(15).toString('base64url');
  if (password.length < 12)
    throw new Error('ADMIN_PASSWORD doit comporter au moins 12 caractères.');

  const department = await prisma.department.findUnique({ where: { code: departmentCode } });
  const roles = await prisma.role.findMany({ where: { code: { in: ['agent', 'admin'] } } });
  const user = await prisma.user.create({
    data: {
      employeeNumber,
      email,
      firstName,
      lastName,
      passwordHash: await new PasswordService().hash(password),
      mustChangePassword: true,
      departmentId: department?.id,
      roles: { create: roles.map((r) => ({ roleId: r.id })) },
    },
  });
  await prisma.auditLog.create({
    data: {
      action: 'user.created',
      objectType: 'user',
      objectId: user.id,
      details: { via: 'create-admin', roles: ['agent', 'admin'] },
    },
  });
  console.log(`Administrateur créé : ${employeeNumber} (${email}).`);
  if (generated)
    console.log(`Mot de passe provisoire (à noter, affiché une seule fois) : ${password}`);
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
