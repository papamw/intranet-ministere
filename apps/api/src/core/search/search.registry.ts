import { Injectable, Logger } from '@nestjs/common';

/**
 * Utilisateur pour lequel la recherche est faite. Chaque fournisseur applique SES règles d'accès à partir de ceci :
 * le noyau ne sait pas ce qu'un module a le droit de montrer.
 */
export interface SearchViewer {
  /** Vide pour un visiteur non connecté (AD-11) : seuls les contenus ouverts à tous sont cherchés. */
  userId: string | null;
  departmentId: string | null;
  roles: string[];
  permissions: string[];
}

export interface SearchHit {
  id: string;
  title: string;
  /** Texte court autour de la correspondance, sans balise. */
  excerpt: string;
  /** Adresse interne de l'élément. */
  link: string;
  date?: string;
  /** Complément affiché sous le titre (catégorie, espace, version…). */
  meta?: string;
}

export interface SearchPage {
  hits: SearchHit[];
  total: number;
}

export interface SearchRequest {
  /** Texte saisi, déjà nettoyé (2 à 100 caractères). */
  text: string;
  limit: number;
  offset: number;
}

export interface SearchProvider {
  /** Libellé du groupe de résultats (« Actualités »). */
  label: string;
  /** Ordre des groupes dans la page. */
  order: number;
  /** Droit de lecture exigé du module : sans lui, le fournisseur n'est pas interrogé. */
  permission: string;
  search(request: SearchRequest, viewer: SearchViewer): Promise<SearchPage>;
}

/**
 * Recherche globale (EF-04). Un module inscrit un fournisseur ; le noyau interroge ceux des modules actifs, avec
 * l'identité de l'appelant, et groupe les résultats par type. Il ne lit jamais les données d'un module.
 */
@Injectable()
export class SearchRegistry {
  private readonly log = new Logger('Recherche');
  private readonly providers = new Map<string, { module: string; provider: SearchProvider }>();

  register(moduleId: string, type: string, provider: SearchProvider): void {
    if (this.providers.has(type)) throw new Error(`Type de recherche déjà inscrit : « ${type} ».`);
    this.providers.set(type, { module: moduleId, provider });
  }

  /** Types disponibles pour cet appelant : module actif, droit de lecture détenu. */
  available(activeModules: Set<string>, permissions: string[]) {
    return [...this.providers.entries()]
      .filter(([, p]) => activeModules.has(p.module) && permissions.includes(p.provider.permission))
      .sort((a, b) => a[1].provider.order - b[1].provider.order)
      .map(([type, p]) => ({ type, label: p.provider.label, provider: p.provider }));
  }

  /** Interroge un fournisseur ; une panne ne casse pas les autres groupes. */
  async run(
    type: string,
    provider: SearchProvider,
    request: SearchRequest,
    viewer: SearchViewer,
  ): Promise<SearchPage & { failed?: boolean }> {
    try {
      return await provider.search(request, viewer);
    } catch (e) {
      this.log.error(
        `Recherche « ${type} » en échec : ${e instanceof Error ? e.message : String(e)}`,
      );
      return { hits: [], total: 0, failed: true };
    }
  }
}
