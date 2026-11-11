import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { RateLimitGuard, RateLimiter } from '../security/rate-limit.js';
import { CsrfGuard, PermissionsGuard } from './guards.js';

/**
 * Gardes exécutés après « session » et « module activé » : CSRF, puis permissions.
 * Ordre global : AuthGuard → ModuleEnabledGuard → RateLimitGuard → CsrfGuard → PermissionsGuard
 * (un module désactivé répond 404 même à un utilisateur sans droits).
 */
@Module({
  exports: [RateLimiter],
  providers: [
    RateLimiter,
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AccessControlModule {}
