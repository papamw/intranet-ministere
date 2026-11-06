import type { PrismaClient } from '../../generated/prisma/client.js';
import { CORE_PERMISSIONS, DEFAULT_SETTINGS, DEPARTMENTS, ROLES } from './core-data.js';

/** Insère ou met à jour les données de référence du noyau. Idempotent. */
export async function seedCore(prisma: PrismaClient): Promise<void> {
  for (const d of DEPARTMENTS) {
    await prisma.department.upsert({
      where: { code: d.code },
      update: { name: d.name },
      create: d,
    });
  }

  for (const r of ROLES) {
    const role = await prisma.role.upsert({
      where: { code: r.code },
      update: { name: r.name, description: r.description },
      create: r,
    });
    for (const permission of CORE_PERMISSIONS[r.code]) {
      await prisma.rolePermission.upsert({
        where: { roleId_permission: { roleId: role.id, permission } },
        update: {},
        create: { roleId: role.id, permission },
      });
    }
  }

  // Un paramètre existant n'est jamais écrasé : l'administrateur peut l'avoir modifié.
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await prisma.setting.upsert({
      where: { key },
      update: {},
      create: { key, value: value as never },
    });
  }
}
