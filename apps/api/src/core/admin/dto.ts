import { ConflictException } from '@nestjs/common';

/** Représentation publique d'un utilisateur : jamais le mot de passe haché. */
export function toUserDto(u: {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  active: boolean;
  mustChangePassword: boolean;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  department: { id: string; code: string; name: string } | null;
  roles: { role: { code: string } }[];
}) {
  return {
    id: u.id,
    employeeNumber: u.employeeNumber,
    firstName: u.firstName,
    lastName: u.lastName,
    email: u.email,
    active: u.active,
    mustChangePassword: u.mustChangePassword,
    lockedUntil: u.lockedUntil,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    department: u.department && {
      id: u.department.id,
      code: u.department.code,
      name: u.department.name,
    },
    roles: u.roles.map((r) => r.role.code).sort(),
  };
}

export const USER_INCLUDE = { department: true, roles: { include: { role: true } } } as const;

/** Convertit une violation d'unicité Prisma (P2002) en 409 lisible. */
export function rethrowConflict(error: unknown): never {
  if ((error as { code?: string }).code === 'P2002') {
    throw new ConflictException('Un utilisateur existe déjà avec ce matricule ou ce courriel.');
  }
  throw error;
}

export const pageOf = (page: number, pageSize: number) => ({
  skip: (page - 1) * pageSize,
  take: pageSize,
});
