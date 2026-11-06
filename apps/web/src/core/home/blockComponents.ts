import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/** Un bloc d'accueil reçoit son titre (déclaré dans le manifeste) et les données calculées par l'API pour l'utilisateur ; il dessine sa propre carte. */
export type HomeBlockComponent = ComponentType<{ data: unknown; title: string }>;

/**
 * Composants des blocs d'accueil : `src/modules/<id>/home-blocks.tsx` exporte par défaut un objet `{ <idDuBloc>: Composant }`.
 * Le noyau les trouve par motif, sans nommer aucun module, et ne télécharge que ceux des modules dont l'API renvoie un bloc.
 */
const loaders = import.meta.glob<{ default: Record<string, HomeBlockComponent> }>(
  '../../modules/*/home-blocks.tsx',
);
const cache = new Map<string, LazyExoticComponent<HomeBlockComponent>>();

export function homeBlockComponent(
  moduleId: string,
  blockId: string,
): LazyExoticComponent<HomeBlockComponent> | undefined {
  const loader = loaders[`../../modules/${moduleId}/home-blocks.tsx`];
  if (!loader) return undefined;
  const key = `${moduleId}.${blockId}`;
  let component = cache.get(key);
  if (!component) {
    component = lazy(async () => {
      const blocks = (await loader()).default;
      return { default: blocks[blockId] ?? (() => null) };
    });
    cache.set(key, component);
  }
  return component;
}
