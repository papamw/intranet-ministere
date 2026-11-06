import { Inject, Injectable } from '@nestjs/common';
import { PRISMA } from '../database/database.module.js';
import type { PrismaClient } from '../database/prisma-client.js';

export interface AuditEntry {
  action: string;
  userId?: string | null;
  objectType?: string;
  objectId?: string;
  ipAddress?: string;
  /** Jamais de mot de passe ni de jeton ici (ES-09). */
  details?: Record<string, unknown>;
}

const FORBIDDEN_KEYS = /pass(word)?|token|secret|hash/i;

/** Ôte récursivement les clés sensibles : dernière barrière avant l'écriture au journal (ES-09). */
function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([k]) => !FORBIDDEN_KEYS.test(k))
        .map(([k, v]) => [k, scrub(v)]),
    );
  }
  return value;
}

@Injectable()
export class AuditService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async record(entry: AuditEntry): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        action: entry.action,
        userId: entry.userId ?? null,
        objectType: entry.objectType,
        objectId: entry.objectId,
        ipAddress: entry.ipAddress,
        details: entry.details ? (scrub(entry.details) as never) : undefined,
      },
    });
  }
}
