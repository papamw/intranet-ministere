import { BadRequestException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { PRISMA } from '../database/database.module.js';
import type { PrismaClient } from '../database/prisma-client.js';
import type { AuthContext } from './auth.types.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';

/** Blocage temporaire après 5 échecs en 15 minutes (ES-01). */
export const MAX_FAILURES = 5;
export const FAILURE_WINDOW_MS = 15 * 60_000;
export const LOCK_DURATION_MS = 15 * 60_000;

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

/** Même message pour un identifiant inconnu, un mauvais mot de passe, un compte bloqué ou désactivé. */
const BAD_CREDENTIALS = 'Identifiant ou mot de passe incorrect, ou compte temporairement bloqué.';

@Injectable()
export class AuthService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async login(identifier: string, password: string, meta: RequestMeta, previousToken?: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { employeeNumber: identifier },
          { email: { equals: identifier, mode: 'insensitive' } },
        ],
      },
    });

    if (!user) {
      await this.passwords.verifyAgainstDummy(password);
      // L'identifiant saisi n'est pas journalisé : il pourrait contenir un mot de passe mal placé (ES-09).
      await this.audit.record({
        action: 'auth.login_failed',
        ipAddress: meta.ipAddress,
        details: { reason: 'unknown_user' },
      });
      throw new UnauthorizedException(BAD_CREDENTIALS);
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      await this.passwords.verifyAgainstDummy(password);
      await this.audit.record({
        action: 'auth.login_blocked',
        userId: user.id,
        ipAddress: meta.ipAddress,
      });
      throw new UnauthorizedException(BAD_CREDENTIALS);
    }

    if (!user.active) {
      await this.passwords.verifyAgainstDummy(password);
      await this.audit.record({
        action: 'auth.login_failed',
        userId: user.id,
        ipAddress: meta.ipAddress,
        details: { reason: 'inactive' },
      });
      throw new UnauthorizedException(BAD_CREDENTIALS);
    }

    if (!(await this.passwords.verify(user.passwordHash, password))) {
      await this.registerFailure(user.id, meta, 'bad_password');
      throw new UnauthorizedException(BAD_CREDENTIALS);
    }

    // Régénération de l'identifiant de session à la connexion (ES-02) : l'ancienne session est fermée.
    await this.sessions.destroyByToken(previousToken);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
    const { token, session } = await this.sessions.create(user.id, meta);
    await this.audit.record({
      action: 'auth.login',
      userId: user.id,
      ipAddress: meta.ipAddress,
      objectType: 'session',
    });
    return { token, sessionId: session.id };
  }

  async logout(token: string | undefined, ctx: AuthContext, meta: RequestMeta) {
    await this.sessions.destroyByToken(token);
    await this.audit.record({
      action: 'auth.logout',
      userId: ctx.user.id,
      ipAddress: meta.ipAddress,
    });
  }

  async changePassword(
    ctx: AuthContext,
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: ctx.user.id } });

    if (!(await this.passwords.verify(user.passwordHash, currentPassword))) {
      // Compte comme un échec de connexion : on ne contourne pas le blocage par cette route.
      await this.registerFailure(user.id, meta, 'password_change');
      throw new BadRequestException('Mot de passe actuel incorrect.');
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException('Le nouveau mot de passe doit être différent de l’actuel.');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await this.passwords.hash(newPassword), mustChangePassword: false },
    });
    await this.sessions.destroyAllForUser(user.id, ctx.sessionId);
    await this.audit.record({
      action: 'auth.password_changed',
      userId: user.id,
      ipAddress: meta.ipAddress,
    });
  }

  /** Enregistre un échec et bloque le compte au-delà de MAX_FAILURES dans la fenêtre. */
  private async registerFailure(userId: string, meta: RequestMeta, reason: string) {
    await this.audit.record({
      action: 'auth.login_failed',
      userId,
      ipAddress: meta.ipAddress,
      details: { reason },
    });
    const failures = await this.prisma.auditLog.count({
      where: {
        userId,
        action: 'auth.login_failed',
        occurredAt: { gte: new Date(Date.now() - FAILURE_WINDOW_MS) },
      },
    });
    const lock = failures >= MAX_FAILURES;
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: failures,
        ...(lock ? { lockedUntil: new Date(Date.now() + LOCK_DURATION_MS) } : {}),
      },
    });
    if (lock) {
      await this.audit.record({
        action: 'auth.account_locked',
        userId,
        ipAddress: meta.ipAddress,
        details: { failures },
      });
    }
  }
}
