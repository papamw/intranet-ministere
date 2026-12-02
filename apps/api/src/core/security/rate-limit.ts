import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service.js';
import type { AuthedRequest } from '../auth/auth.types.js';

export const RATE_LIMIT = 'security:rate-limit';

export interface RateLimitRule {
  /** Nom de la règle : une fenêtre distincte par nom. */
  name: string;
  /** Requêtes permises par fenêtre. */
  max: number;
  windowSeconds: number;
  /** `ip` : par adresse ; `account` : par compte connecté, par adresse pour un visiteur ; `both` : les deux clés. */
  by?: 'ip' | 'account' | 'both';
}

/** Limite le débit d'une route (ES-08). La règle s'applique à l'adresse IP et, si connecté, au compte. */
export const RateLimit = (rule: RateLimitRule) => SetMetadata(RATE_LIMIT, rule);

interface Bucket {
  count: number;
  resetAt: number;
  reported: boolean;
}

/**
 * Fenêtres fixes en mémoire du processus API. Une seule instance d'API est déployée (docker-compose) ; avec
 * plusieurs instances, la limite serait par instance (voir docs/security.md).
 */
@Injectable()
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  /** Compte une requête ; renvoie le délai d'attente en secondes si la limite est dépassée. */
  hit(
    key: string,
    rule: RateLimitRule,
    now = Date.now(),
  ): { retryAfter: number; first: boolean } | null {
    if (this.buckets.size > 10_000) this.sweep(now);
    let b = this.buckets.get(key);
    if (!b || b.resetAt <= now) {
      b = { count: 0, resetAt: now + rule.windowSeconds * 1000, reported: false };
      this.buckets.set(key, b);
    }
    b.count += 1;
    if (b.count <= rule.max) return null;
    const first = !b.reported;
    b.reported = true;
    return { retryAfter: Math.max(1, Math.ceil((b.resetAt - now) / 1000)), first };
  }

  reset() {
    this.buckets.clear();
  }

  private sweep(now: number) {
    for (const [k, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(k);
  }
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.getAllAndOverride<RateLimitRule | undefined>(RATE_LIMIT, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!rule) return true;
    const factor = Number(process.env.RATE_LIMIT_FACTOR ?? '1') || 1;
    const effective = { ...rule, max: Math.max(1, Math.round(rule.max * factor)) };
    const http = context.switchToHttp();
    const req = http.getRequest<AuthedRequest>();
    const userId = req.auth?.user.id;
    const by = rule.by ?? 'both';
    const keys: string[] = [];
    // « account » : un agent connecté est limité par son compte (des centaines d'agents peuvent partager une adresse
    // derrière la traduction d'adresses du ministère) ; un visiteur, qui n'a pas de compte, par son adresse.
    if (by === 'ip' || by === 'both' || (by === 'account' && !userId))
      keys.push(`${rule.name}|ip|${req.ip ?? '?'}`);
    if (by !== 'ip' && userId) keys.push(`${rule.name}|user|${userId}`);

    for (const key of keys) {
      const over = this.limiter.hit(key, effective);
      if (!over) continue;
      http.getResponse<Response>().setHeader('Retry-After', String(over.retryAfter));
      // Une seule entrée au journal par fenêtre et par clé : pas d'inondation par un attaquant.
      if (over.first) {
        await this.audit.record({
          action: 'security.rate_limited',
          userId: userId ?? null,
          ipAddress: req.ip,
          details: { rule: rule.name, limit: effective.max, windowSeconds: rule.windowSeconds },
        });
      }
      throw new HttpException(
        'Trop de requêtes. Réessayez dans quelques instants.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
