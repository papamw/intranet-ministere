import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CONFIG, type AppConfig } from '../config/config.js';
import { CSRF_HEADER, SESSION_COOKIE, type AuthedRequest } from './auth.types.js';
import { ALLOW_PASSWORD_CHANGE, IS_PUBLIC, PERMISSIONS } from './decorators.js';
import { SessionService } from './session.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Toute route exige une session valide, sauf si elle est marquée `@Public()` (ES-03). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const auth = await this.sessions.resolve(req.cookies?.[SESSION_COOKIE]);
    if (!auth) throw new UnauthorizedException('Connexion requise.');
    req.auth = auth;

    // Tant que le mot de passe provisoire n'est pas changé, seules les routes prévues sont accessibles (EF-02).
    if (
      auth.user.mustChangePassword &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE, targets)
    ) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'Vous devez changer votre mot de passe provisoire.',
      });
    }
    return true;
  }
}

/**
 * Protection CSRF des requêtes qui modifient des données (ES-02) :
 *  - l'en-tête `Origin`, s'il est présent, doit correspondre à l'hôte ou à une origine autorisée ;
 *  - une requête authentifiée doit porter le jeton `X-CSRF-Token` lié à sa session.
 * Le cookie de session est en plus `SameSite=Lax`.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    if (SAFE_METHODS.has(req.method)) return true;

    const origin = req.headers.origin;
    if (origin !== undefined && !this.isAllowedOrigin(origin, req.headers.host)) {
      throw new ForbiddenException('Origine de la requête refusée.');
    }
    if (req.auth && !this.sessions.isValidCsrf(req.auth.sessionId, req.header(CSRF_HEADER))) {
      throw new ForbiddenException('Jeton CSRF manquant ou invalide.');
    }
    return true;
  }

  private isAllowedOrigin(origin: string, host: string | undefined): boolean {
    if (this.config.allowedOrigins.includes(origin)) return true;
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
}

/** Vérifie les permissions nommées déclarées par `@RequirePermission(...)` (AD-06). */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;
    const granted = context.switchToHttp().getRequest<AuthedRequest>().auth?.permissions ?? [];
    if (required.every((p) => granted.includes(p))) return true;
    throw new ForbiddenException('Droits insuffisants.');
  }
}
