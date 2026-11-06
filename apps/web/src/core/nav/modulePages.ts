import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/**
 * Pages de module chargées à la demande : `src/modules/<id>/page.tsx`. Le noyau ne nomme aucun module : le motif
 * ci-dessous les trouve tous, et le code d'un module désactivé n'est jamais téléchargé (section 3, « Pages »).
 */
const loaders = import.meta.glob<{ default: ComponentType }>('../../modules/*/page.tsx');
const cache = new Map<string, LazyExoticComponent<ComponentType>>();

export function pageForModule(id: string): LazyExoticComponent<ComponentType> | undefined {
  const loader = loaders[`../../modules/${id}/page.tsx`];
  if (!loader) return undefined;
  let page = cache.get(id);
  if (!page) {
    page = lazy(loader);
    cache.set(id, page);
  }
  return page;
}
