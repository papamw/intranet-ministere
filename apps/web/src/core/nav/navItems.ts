import type { MenuItem } from '@intranet/shared';

/** Entrée de navigation : une entrée du menu de l'API, plus la phase qui apporte le contenu de la page. */
export interface NavItem extends MenuItem {
  /** Phase du plan de réalisation qui apporte le contenu de la page (affichage du gabarit vide). */
  phase?: number;
}

const item = (
  id: string,
  name: string,
  route: string,
  row: NavItem['row'],
  order: number,
  extra: Partial<NavItem> = {},
): NavItem => ({
  id,
  name,
  route,
  row,
  order,
  enabled: true,
  comingSoon: false,
  core: false,
  ...extra,
});

/**
 * Menu de repli de la phase 0, identique à ce que renvoie \`GET /api/menu\` pour un administrateur.
 * Il est remplacé par la réponse de l'API dès que l'interface de connexion existe (EF-03).
 */
export const NAV_ITEMS: NavItem[] = [
  item('home', 'Accueil', '/', 'main', 10, { core: true, phase: 2 }),
  item('news', 'Actualités et annonces', '/actualites', 'main', 20, { phase: 2 }),
  item('documents', 'Partage de données', '/documents', 'main', 30, { phase: 3 }),
  item('tools', 'Outils informatiques', '/outils', 'main', 40, { phase: 4 }),
  item('applications', 'Applications DSSI', '/applications', 'main', 50, { phase: 4 }),
  item('admin', 'Administration', '/admin', 'main', 60, { core: true, phase: 1 }),
  item('directory', 'Annuaire des agents', '/annuaire', 'complementary', 10, {
    enabled: false,
    comingSoon: true,
  }),
  item('support', 'Support informatique', '/support', 'complementary', 20, {
    enabled: false,
    comingSoon: true,
  }),
  item('rooms', 'Réservation de salles', '/salles', 'complementary', 30, {
    enabled: false,
    comingSoon: true,
  }),
  item('training', 'Formations', '/formations', 'complementary', 40, {
    enabled: false,
    comingSoon: true,
  }),
  item('assistant', 'Assistant documentaire', '/assistant', 'complementary', 50, {
    enabled: false,
    comingSoon: true,
  }),
];

export function itemsOfRow(items: NavItem[], row: NavItem['row']): NavItem[] {
  return items.filter((i) => i.row === row).sort((a, b) => a.order - b.order);
}
