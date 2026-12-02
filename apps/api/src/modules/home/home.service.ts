import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../../core/audit/audit.service.js';
import { HomeBlockRegistry, type HomeContext } from '../../core/home/home-block.registry.js';
import { ModuleRegistryService, type ModuleState } from '../../core/modules/registry.service.js';
import { SettingsService } from '../../core/settings/settings.service.js';

export const QUICK_LINKS_KEY = 'home.quick_links';

export interface HomeUser extends HomeContext {
  /** Vide pour un visiteur : salutation sans nom. */
  firstName: string | null;
}

/** Page d'accueil (EF-10 à EF-14) : salutation, accès rapides et blocs des modules actifs. */
@Injectable()
export class HomeService {
  constructor(
    @Inject(ModuleRegistryService) private readonly modules: ModuleRegistryService,
    @Inject(HomeBlockRegistry) private readonly blocks: HomeBlockRegistry,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Pages que l'on peut proposer en raccourci : actives, visibles de l'utilisateur, hors Accueil lui-même. */
  private candidates(visible: ModuleState[]) {
    return visible.filter((m) => m.enabled && !m.comingSoon && m.id !== 'home');
  }

  /**
   * Accès rapides (EF-11) : par défaut les pages principales, dans l'ordre du menu ; sinon la liste choisie par
   * l'administrateur. Les modules désactivés ou non visibles de l'utilisateur en sont retirés.
   */
  private async quickLinks(visible: ModuleState[]) {
    const configured = await this.settings.getJson<string[] | null>(QUICK_LINKS_KEY, null);
    const usable = this.candidates(visible);
    const chosen = configured
      ? configured
          .map((id) => usable.find((m) => m.id === id))
          .filter((m): m is ModuleState => Boolean(m))
      : usable.filter((m) => m.row === 'main' && !m.core);
    return chosen.map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description,
      route: m.route,
    }));
  }

  async home(user: HomeUser) {
    const visible = await this.modules.visibleFor(user.roles);
    const visibleIds = new Set(
      this.candidates(visible)
        .map((m) => m.id)
        .concat(visible.filter((m) => m.core).map((m) => m.id)),
    );
    const ctx: HomeContext = {
      userId: user.userId,
      roles: user.roles,
      permissions: user.permissions,
    };

    // Seuls les blocs des modules actifs et visibles sont calculés (EF-14) ; chacun est isolé des autres.
    const declared = this.modules
      .declaredHomeBlocks()
      .filter((b) => visibleIds.has(b.module) && this.blocks.has(b.module, b.id));
    const blocks = (
      await Promise.all(
        declared.map(async (b) => {
          const res = await this.blocks.resolve(b.module, b.id, ctx);
          return {
            id: `${b.module}.${b.id}`,
            module: b.module,
            title: b.title,
            order: b.order,
            column: b.column,
            ...(res.ok ? { data: res.data } : { error: true }),
          };
        }),
      )
    ).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

    return {
      greeting: { firstName: user.firstName },
      actions: this.blocks.actionsFor(visibleIds, user.permissions),
      quickLinks: await this.quickLinks(visible),
      blocks,
    };
  }

  /** Réglage des accès rapides (administrateur) : liste courante et pages proposables. */
  async quickLinksConfig(roles: string[]) {
    const visible = await this.modules.visibleFor(roles);
    const available = this.candidates(visible).map((m) => ({ id: m.id, name: m.name }));
    const configured = await this.settings.getJson<string[] | null>(QUICK_LINKS_KEY, null);
    return {
      moduleIds: configured ?? (await this.quickLinks(visible)).map((l) => l.id),
      custom: configured !== null,
      available,
    };
  }

  async setQuickLinks(moduleIds: string[], roles: string[], actorId: string, ip?: string) {
    const usable = new Set(this.candidates(await this.modules.visibleFor(roles)).map((m) => m.id));
    const unknown = moduleIds.filter((id) => !usable.has(id));
    if (unknown.length)
      throw new BadRequestException(`Page inconnue ou non disponible : ${unknown.join(', ')}.`);
    if (new Set(moduleIds).size !== moduleIds.length)
      throw new BadRequestException('Une page ne peut figurer qu’une fois.');
    await this.settings.setJson(QUICK_LINKS_KEY, moduleIds);
    await this.audit.record({
      action: 'home.quick_links_changed',
      userId: actorId,
      ipAddress: ip,
      objectType: 'settings',
      objectId: QUICK_LINKS_KEY,
      details: { moduleIds },
    });
    return this.quickLinksConfig(roles);
  }

  /** Revient à l'ordre par défaut. */
  async resetQuickLinks(roles: string[], actorId: string, ip?: string) {
    await this.settings.setJson(QUICK_LINKS_KEY, null);
    await this.audit.record({
      action: 'home.quick_links_changed',
      userId: actorId,
      ipAddress: ip,
      objectType: 'settings',
      objectId: QUICK_LINKS_KEY,
      details: { reset: true },
    });
    return this.quickLinksConfig(roles);
  }
}
