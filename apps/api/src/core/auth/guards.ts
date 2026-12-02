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
import { CSRF_HEADER, SESSION_COOKIE, permissionsOf, type AuthedRequest } from './auth.types.js';
import { ALLOW_PASSWORD_CHANGE, IS_PUBLIC, OPEN_READ, PERMISSIONS } from './decorators.js';
import { SessionService } from './session.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Toute route exige une session valide (ES-03), sauf `@Public()` (sans aucun contrôle) et `@OpenRead()` (lecture
 * libre, AD-11 : sans session, la requête porte les droits du visiteur).
 */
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
    if (!auth) {
      const openRead =
        this.reflector.getAllAndOverride<boolean>(OPEN_READ, targets) &&
        SAFE_METHODS.has(req.method);
      if (!openRead) throw new UnauthorizedException('Connexion requise.');
      req.visitor = { permissions: await this.sessions.visitorPermissions() };
      return true;
    }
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
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    if (required.every((p) => permissionsOf(req).includes(p))) return true;
    // Un visiteur à qui il manque un droit doit se connecter : 401, que l'interface traduit en invitation.
    if (!req.auth) throw new UnauthorizedException('Connexion requise.');
    throw new ForbiddenException('Droits insuffisants.');
  }
}
