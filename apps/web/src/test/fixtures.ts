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

/** Menu tel que `GET /api/menu` le renvoie à un administrateur (15 modules). */
export const ADMIN_MENU: MenuItem[] = [
  item('home', 'Accueil', '/', 'main', 10, { core: true }),
  item('news', 'Actualités et annonces', '/actualites', 'main', 20),
  item('documents', 'Partage de données', '/documents', 'main', 30),
  item('tools', 'Outils informatiques', '/outils', 'main', 40),
  item('applications', 'Applications DSSI', '/applications', 'main', 50),
  item('admin', 'Administration', '/admin', 'main', 60, { core: true }),
  item('contacts', 'Contacts utiles', '/contacts', 'main', 70, soon),
  item('directory', 'Annuaire des agents', '/annuaire', 'complementary', 10),
  item('support', 'Support informatique', '/support', 'complementary', 20),
  item('rooms', 'Réservation de salles', '/salles', 'complementary', 30),
  item('training', 'Formations', '/formations', 'complementary', 40),
  item('assistant', 'Assistant documentaire', '/assistant', 'complementary', 50, soon),
  item('media', 'Médiathèque', '/mediatheque', 'complementary', 60, soon),
  item('statistics', 'Statistiques', '/statistiques', 'complementary', 70),
  item('documentation', 'Documentation', '/documentation', 'complementary', 80),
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

/** Réponse de `GET /api/home` pour un administrateur : salutation, accès rapides, blocs du module Actualités. */
export const HOME_DATA = {
  greeting: { firstName: 'Awa' },
  actions: [{ id: 'news.publish', label: 'Publier une actualité', route: '/actualites/nouvelle' }],
  quickLinks: [
    {
      id: 'news',
      name: 'Actualités et annonces',
      description: 'Publication et validation des communications internes.',
      route: '/actualites',
    },
    {
      id: 'tools',
      name: 'Outils informatiques',
      description: 'Catalogue de logiciels validés.',
      route: '/outils',
    },
  ],
  blocks: [
    {
      id: 'news.pinned',
      module: 'news',
      title: 'À la une',
      order: 5,
      column: 'main',
      data: {
        id: 'p-1',
        title: 'Mise à jour de la politique d’usage du matériel informatique',
        excerpt: 'Lecture recommandée pour l’ensemble des agents.',
        category: { id: 'c-1', name: 'Notes de service', numbered: true },
        author: { id: 'u-9', firstName: 'Moussa', lastName: 'Fall' },
        status: 'published',
        pinned: true,
        publishedAt: '2026-11-04T09:00:00.000Z',
        scheduled: false,
        expiresAt: null,
        reference: 'N° 12/2026',
        version: 1,
        submittedAt: null,
        updatedAt: '2026-11-04T09:00:00.000Z',
      },
    },
    {
      id: 'news.recent-news',
      module: 'news',
      title: 'Actualités récentes',
      order: 20,
      column: 'main',
      data: [
        {
          id: 'p-2',
          title: 'Calendrier de la campagne d’évaluation',
          excerpt: '',
          category: { id: 'c-2', name: 'Ressources humaines', numbered: false },
          author: { id: 'u-9', firstName: 'Moussa', lastName: 'Fall' },
          status: 'published',
          pinned: false,
          publishedAt: '2026-11-03T09:00:00.000Z',
          scheduled: false,
          expiresAt: null,
          reference: null,
          version: 1,
          submittedAt: null,
          updatedAt: '2026-11-03T09:00:00.000Z',
        },
      ],
    },
    {
      id: 'news.agenda',
      module: 'news',
      title: 'Agenda',
      order: 20,
      column: 'side',
      data: [
        {
          id: 'e-1',
          title: 'Comité de pilotage du système d’information',
          date: '2026-11-06',
          time: '10:00',
          location: 'Salle A',
        },
      ],
    },
  ],
};

export const EMPTY_NOTIFICATIONS = { items: [], total: 0, unread: 0, page: 1, pageSize: 20 };

/** Visiteur non connecté (AD-11) : menu sans Administration, accueil sans salutation nominative ni action. */
export const VISITOR_MENU: MenuItem[] = ADMIN_MENU.filter((i) => i.id !== 'admin');
export const VISITOR_HOME = { ...HOME_DATA, greeting: { firstName: null }, actions: [] };
