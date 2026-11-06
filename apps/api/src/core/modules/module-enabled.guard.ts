import {
  Inject,
  Injectable,
  NotFoundException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { AuthedRequest } from '../auth/auth.types.js';
import { ModuleRegistryService } from './registry.service.js';

/**
 * Un module désactivé (ou dont le code a disparu) répond 404 sur toutes ses routes `/api/<id>/…` (EM-02).
 * L'activation prend effet sans redémarrage (EF-60). Placé après l'authentification : un visiteur non connecté
 * reçoit 401, pas une indication sur les modules installés.
 */
@Injectable()
export class ModuleEnabledGuard implements CanActivate {
  constructor(@Inject(ModuleRegistryService) private readonly registry: ModuleRegistryService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const match = /^\/api\/([a-z][a-z0-9-]*)(?:\/|$)/.exec(req.path);
    if (!match) return true;
    const state = (await this.registry.states()).get(match[1]!);
    if (state && (!state.enabled || !state.installed)) throw new NotFoundException();
    return true;
  }
}
