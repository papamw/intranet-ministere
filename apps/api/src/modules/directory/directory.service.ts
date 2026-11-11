import { Inject, Injectable } from '@nestjs/common';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { Prisma } from '../../generated/prisma/client.js';
import { termsOf } from '../../core/search/text-match.js';
import { PAGE_SIZE } from './schemas.js';

export interface DirectoryEntry {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  department: { id: string; code: string; name: string } | null;
}

/** Comptes actifs seulement ; ni matricule, ni rôles, ni dates de connexion : le minimum utile (ES-03). */
@Injectable()
export class DirectoryService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  private where(text: string | undefined, department?: string): Prisma.UserWhereInput {
    const terms = termsOf(text ?? '');
    return {
      active: true,
      ...(department ? { departmentId: department } : {}),
      AND: terms.map((t) => ({
        OR: [
          { firstName: { contains: t, mode: 'insensitive' as const } },
          { lastName: { contains: t, mode: 'insensitive' as const } },
          { email: { contains: t, mode: 'insensitive' as const } },
          { department: { name: { contains: t, mode: 'insensitive' as const } } },
        ],
      })),
    };
  }

  async list(input: { q?: string; department?: string; page: number }) {
    const where = this.where(input.q, input.department);
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
        skip: (input.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          department: { select: { id: true, code: true, name: true } },
        },
      }),
    ]);
    return { total, page: input.page, pageSize: PAGE_SIZE, items: rows satisfies DirectoryEntry[] };
  }

  departments() {
    return this.prisma.department.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true },
    });
  }

  /** Utilisé par la recherche globale : nom normalisé pour l'extrait. */
  static label(u: { firstName: string; lastName: string }) {
    return `${u.firstName} ${u.lastName}`.trim();
  }
}
