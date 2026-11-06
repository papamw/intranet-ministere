import type { MenuItem } from '@intranet/shared';

/** Entrée de navigation : une entrée du menu renvoyé par `GET /api/menu` (EF-03). */
export type NavItem = MenuItem;

export function itemsOfRow(items: NavItem[], row: NavItem['row']): NavItem[] {
  return items.filter((i) => i.row === row).sort((a, b) => a.order - b.order);
}
