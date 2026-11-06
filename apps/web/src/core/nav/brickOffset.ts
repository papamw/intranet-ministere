/** Largeur d'un onglet, identique pour toutes les briques (cahier des charges, section 4). */
export const TAB_WIDTH = 168;

/**
 * Décalage horizontal à ajouter à la rangée du haut pour obtenir l'effet de briques.
 *
 * Les deux rangées sont centrées sur le même axe. Si l'écart de nombre d'onglets est impair
 * (6 en bas, 5 en haut), le centrage décale déjà la rangée d'un demi-onglet : rien à ajouter.
 * S'il est pair, il faut ajouter ce demi-onglet (84 px).
 */
export function topRowOffset(bottomCount: number, topCount: number): number {
  if (bottomCount === 0 || topCount === 0) return 0;
  return Math.abs(bottomCount - topCount) % 2 === 0 ? TAB_WIDTH / 2 : 0;
}
