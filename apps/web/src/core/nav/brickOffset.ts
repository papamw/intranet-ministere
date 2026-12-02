/** Largeur d'un onglet, identique pour toutes les briques (cahier des charges, section 4). */
export const TAB_WIDTH = 168;

/**
 * Décalage horizontal à ajouter à la rangée du haut pour obtenir l'effet de briques.
 *
 * Les deux rangées sont toujours centrées sur le même axe vertical : rien n'est ajouté. Si l'écart
 * de nombre d'onglets est impair (7 en bas, 6 en haut), le centrage décale lui-même la rangée du haut
 * d'un demi-onglet (84 px) : effet d'écailles. S'il est pair (6 en bas, 4 en haut), les briques
 * s'alignent bord à bord, sans décalage.
 *
 * Décision du 2026-11-24 (demande du propriétaire du projet) : la section 4 du cahier des charges
 * demandait d'ajouter 84 px quand l'écart est pair ; cela décalait la rangée du haut hors de l'axe.
 */
export function topRowOffset(bottomCount: number, topCount: number): number {
  if (bottomCount === 0 || topCount === 0) return 0;
  return 0;
}
