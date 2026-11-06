/** Rangée d'onglets : modules principaux (bas) ou complémentaires (haut). */
export type TabRow = 'principale' | 'complementaire';

/**
 * Manifeste d'un module (cahier des charges, section 3).
 * Version de départ : sera complétée en phase 1 (droits, version minimale du noyau, etc.).
 */
export interface ModuleManifest {
  id: string;
  name: string;
  version: string;
  route: string;
  row: TabRow;
  order: number;
}
