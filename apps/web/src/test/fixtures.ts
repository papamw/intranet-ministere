import type { MenuItem } from '@intranet/shared';

const item = (
  id: string,
  name: string,
  route: string,
  row: MenuItem['row'],
  order: number,
  extra: Partial<MenuItem> = {},
): MenuItem => ({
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

const soon = { enabled: false, comingSoon: true } as const;

/** Menu tel que `GET /api/menu` le renvoie à un administrateur (11 modules livrés). */
export const ADMIN_MENU: MenuItem[] = [
  item('home', 'Accueil', '/', 'main', 10, { core: true }),
  item('news', 'Actualités et annonces', '/actualites', 'main', 20),
  item('documents', 'Partage de données', '/documents', 'main', 30),
  item('tools', 'Outils informatiques', '/outils', 'main', 40),
  item('applications', 'Applications DSSI', '/applications', 'main', 50),
  item('admin', 'Administration', '/admin', 'main', 60, { core: true }),
  item('directory', 'Annuaire des agents', '/annuaire', 'complementary', 10, soon),
  item('support', 'Support informatique', '/support', 'complementary', 20, soon),
  item('rooms', 'Réservation de salles', '/salles', 'complementary', 30, soon),
  item('training', 'Formations', '/formations', 'complementary', 40, soon),
  item('assistant', 'Assistant documentaire', '/assistant', 'complementary', 50, soon),
];

export const ADMIN_PROFILE = {
  id: 'u-1',
  employeeNumber: 'A-001',
  firstName: 'Awa',
  lastName: 'Diop',
  email: 'awa.diop@example.test',
  mustChangePassword: false,
  department: { id: 'd-1', code: 'DSSI', name: 'Direction des systèmes et services d’information' },
  roles: ['admin', 'agent'],
  permissions: ['core.modules.manage'],
  csrfToken: 'csrf-test-token',
};
