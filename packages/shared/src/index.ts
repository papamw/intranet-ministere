/** Rangée d'onglets : modules principaux (bas) ou complémentaires (haut). */
export type TabRow = 'main' | 'complementary';

/** Entrée du menu renvoyée par `GET /api/menu` (EF-03). */
export interface MenuItem {
  id: string;
  name: string;
  route: string;
  row: TabRow;
  order: number;
  /** Faux pour un module « bientôt disponible » : affiché mais non navigable. */
  enabled: boolean;
  comingSoon: boolean;
  /** Module du noyau (Accueil, Administration). */
  core: boolean;
}

export interface MenuResponse {
  items: MenuItem[];
}
