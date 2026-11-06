import { Global, Injectable, Logger, Module } from '@nestjs/common';

/** Utilisateur pour lequel le bloc est calculé : les fournisseurs filtrent selon ses droits. */
export interface HomeContext {
  userId: string;
  roles: string[];
  permissions: string[];
}
export type HomeBlockProvider = (ctx: HomeContext) => Promise<unknown>;

/**
 * Blocs de la page d'accueil (EF-14). Un module déclare ses blocs dans son manifeste (`homeBlocks`) et en inscrit
 * le fournisseur ici ; la page d'accueil ne connaît aucun module. Un module désactivé n'est jamais interrogé :
 * son bloc disparaît.
 */
@Injectable()
export class HomeBlockRegistry {
  private readonly log = new Logger('Accueil');
  private readonly providers = new Map<string, HomeBlockProvider>();

  register(moduleId: string, blockId: string, provider: HomeBlockProvider): void {
    const key = `${moduleId}.${blockId}`;
    if (this.providers.has(key)) throw new Error(`Bloc d'accueil déjà inscrit : « ${key} ».`);
    this.providers.set(key, provider);
  }

  has(moduleId: string, blockId: string): boolean {
    return this.providers.has(`${moduleId}.${blockId}`);
  }

  /** Calcule un bloc ; une panne n'empêche pas le reste de la page de s'afficher. */
  async resolve(
    moduleId: string,
    blockId: string,
    ctx: HomeContext,
  ): Promise<{ ok: true; data: unknown } | { ok: false }> {
    const provider = this.providers.get(`${moduleId}.${blockId}`);
    if (!provider) return { ok: false };
    try {
      return { ok: true, data: await provider(ctx) };
    } catch (e) {
      this.log.error(
        `Bloc « ${moduleId}.${blockId} » en échec : ${e instanceof Error ? e.message : String(e)}`,
      );
      return { ok: false };
    }
  }
}

@Global()
@Module({ providers: [HomeBlockRegistry], exports: [HomeBlockRegistry] })
export class HomeBlocksModule {}
