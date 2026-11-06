import type { ModuleManifest } from '@intranet/shared';

/** Entrée de navigation : un manifeste, plus l'état d'activation et le groupe visuel. */
export interface NavItem extends ModuleManifest {
  /** Un module désactivé reste visible (« bientôt disponible ») mais n'est pas navigable. */
  enabled: boolean;
  /** `administration` : onglet affiché dans son propre repère de navigation (rangée du bas). */
  group?: 'administration';
  /** Phase du plan de réalisation qui apporte le contenu de la page. */
  phase?: number;
}

/**
 * Liste statique de la phase 0.
 * En phase 1, elle est remplacée par la réponse de `GET /api/menu` (EF-03) ;
 * la forme des entrées est déjà celle d'un manifeste de module.
 */
export const NAV_ITEMS: NavItem[] = [
  {
    id: 'accueil',
    name: 'Accueil',
    version: '0.0.0',
    route: '/',
    row: 'principale',
    order: 10,
    enabled: true,
    phase: 2,
  },
  {
    id: 'actualites',
    name: 'Actualités et annonces',
    version: '0.0.0',
    route: '/actualites',
    row: 'principale',
    order: 20,
    enabled: true,
    phase: 2,
  },
  {
    id: 'documents',
    name: 'Partage de données',
    version: '0.0.0',
    route: '/documents',
    row: 'principale',
    order: 30,
    enabled: true,
    phase: 3,
  },
  {
    id: 'outils',
    name: 'Outils informatiques',
    version: '0.0.0',
    route: '/outils',
    row: 'principale',
    order: 40,
    enabled: true,
    phase: 4,
  },
  {
    id: 'applications',
    name: 'Applications DSSI',
    version: '0.0.0',
    route: '/applications',
    row: 'principale',
    order: 50,
    enabled: true,
    phase: 4,
  },
  {
    id: 'admin',
    name: 'Administration',
    version: '0.0.0',
    route: '/admin',
    row: 'principale',
    order: 60,
    enabled: true,
    group: 'administration',
    phase: 1,
  },
  {
    id: 'annuaire',
    name: 'Annuaire des agents',
    version: '0.0.0',
    route: '/annuaire',
    row: 'complementaire',
    order: 10,
    enabled: false,
  },
  {
    id: 'support',
    name: 'Support informatique',
    version: '0.0.0',
    route: '/support',
    row: 'complementaire',
    order: 20,
    enabled: false,
  },
  {
    id: 'salles',
    name: 'Réservation de salles',
    version: '0.0.0',
    route: '/salles',
    row: 'complementaire',
    order: 30,
    enabled: false,
  },
  {
    id: 'formations',
    name: 'Formations',
    version: '0.0.0',
    route: '/formations',
    row: 'complementaire',
    order: 40,
    enabled: false,
  },
  {
    id: 'assistant',
    name: 'Assistant documentaire',
    version: '0.0.0',
    route: '/assistant',
    row: 'complementaire',
    order: 50,
    enabled: false,
  },
];

export function itemsOfRow(items: NavItem[], row: ModuleManifest['row']): NavItem[] {
  return items.filter((i) => i.row === row).sort((a, b) => a.order - b.order);
}
