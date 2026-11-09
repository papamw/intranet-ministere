import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, type AppConfig } from '../config/config.js';
import { PRISMA } from '../database/database.module.js';
import type { PrismaClient } from '../database/prisma-client.js';
import { SettingsService } from '../settings/settings.service.js';
import type { AuthContext } from './auth.types.js';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** Les écritures de `last_activity_at` sont espacées pour ne pas écrire à chaque requête. */
const TOUCH_INTERVAL_MS = 30_000;

@Injectable()
export class SessionService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(SettingsService) private readonly settings: SettingsService,
  ) {}

  /** Permissions du rôle visiteur (AD-11), relues à chaque requête : un retrait par l'administrateur vaut tout de suite. */
  async visitorPermissions(): Promise<string[]> {
    const rows = await this.prisma.rolePermission.findMany({
      where: { role: { code: 'visitor' } },
      select: { permission: true },
    });
    return rows.map((r) => r.permission).filter((p) => p.endsWith('.read'));
  }

  /** Crée une session ; seule l'empreinte du jeton est stockée (AD-07). */
  async create(userId: string, meta: { ipAddress?: string; userAgent?: string }) {
    const token = randomBytes(32).toString('base64url');
    const session = await this.prisma.session.create({
      data: {
        tokenHash: sha256(token),
        userId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent?.slice(0, 300),
        expiresAt: new Date(Date.now() + this.config.sessionMaxHours * 3_600_000),
      },
    });
    return { token, session };
  }

  /** Retrouve le contexte d'une session ; `null` si elle est inconnue, expirée, inactive ou si le compte est désactivé. */
  async resolve(token: string | undefined): Promise<AuthContext | null> {
    if (!token) return null;
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: {
        user: {
          include: {
            department: true,
            roles: { include: { role: { include: { permissions: true } } } },
          },
        },
      },
    });
    if (!session) return null;

    const now = Date.now();
    const idleMinutes = await this.settings.getNumber('session.idle_minutes', 30);
    const idleExpired = session.lastActivityAt.getTime() + idleMinutes * 60_000 < now;
    if (session.expiresAt.getTime() < now || idleExpired || !session.user.active) {
      await this.prisma.session.deleteMany({ where: { id: session.id } });
      return null;
    }
    if (now - session.lastActivityAt.getTime() > TOUCH_INTERVAL_MS) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { lastActivityAt: new Date(now) },
      });
    }

    const { user } = session;
    return {
      sessionId: session.id,
      user: {
        id: user.id,
        employeeNumber: user.employeeNumber,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        mustChangePassword: user.mustChangePassword,
        department: user.department && {
          id: user.department.id,
          code: user.department.code,
          name: user.department.name,
        },
      },
      roles: user.roles.map((r) => r.role.code).sort(),
      permissions: [
        ...new Set(user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission))),
      ].sort(),
    };
  }

  destroyByToken(token: string | undefined) {
    if (!token) return Promise.resolve();
    return this.prisma.session
      .deleteMany({ where: { tokenHash: sha256(token) } })
      .then(() => undefined);
  }

  /** Ferme les sessions d'un utilisateur, sauf éventuellement la session courante. */
  async destroyAllForUser(userId: string, exceptSessionId?: string) {
    await this.prisma.session.deleteMany({
      where: { userId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    });
  }

  /** Jeton CSRF lié à la session : HMAC de l'identifiant de session avec la clé du serveur (ES-02). */
  csrfTokenFor(sessionId: string): string {
    return createHmac('sha256', this.config.sessionSecret).update(sessionId).digest('hex');
  }

  isValidCsrf(sessionId: string, provided: string | undefined): boolean {
    if (!provided) return false;
    const expected = Buffer.from(this.csrfTokenFor(sessionId));
    const actual = Buffer.from(provided);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }
}
