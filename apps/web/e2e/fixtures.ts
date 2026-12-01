import type { Page } from '@playwright/test';
import {
  ADMIN_MENU,
  ADMIN_PROFILE,
  HOME_DATA,
  VISITOR_HOME,
  VISITOR_MENU,
} from '../src/test/fixtures';
import { documentsBackend } from './fakeDocuments';
import { newsBackend } from './fakeNews';
import { ADMIN_DATA } from '../src/test/adminFixtures';

export const GOOD_PASSWORD = 'Un-bon-mot-de-passe-12';

/** Droits de l'utilisateur simulé : administrateur et éditeur, pour exercer tous les écrans. */
const PERMISSIONS = [
  'core.modules.manage',
  'home.read',
  'home.manage',
  'news.read',
  'news.submit',
  'news.publish',
  'news.manage',
  'documents.read',
  'documents.upload',
  'tools.read',
  'tools.request',
  'tools.manage',
  'applications.read',
  'applications.suggest',
  'applications.manage',
  'directory.read',
  'support.create',
  'support.manage',
  'statistics.read',
  'statistics.manage',
  'documentation.read',
  'documentation.manage',
  'rooms.read',
  'rooms.book',
  'rooms.manage',
  'training.read',
  'training.manage',
];

const STAT = {
  id: 's1',
  title: 'Trafic routier 2025',
  kind: 'report',
  summary: 'Comptages et évolution du trafic sur le réseau classé.',
  year: 2025,
  status: 'published',
  publishedAt: '2026-03-01T09:00:00.000Z',
  updatedAt: '2026-03-01T09:00:00.000Z',
  file: { name: 'trafic-2025.xlsx', extension: 'xlsx', size: 20480, scanStatus: 'clean' },
};
const STAT_MANAGER = {
  id: 'u-2',
  firstName: 'Moussa',
  lastName: 'Fall',
  employeeNumber: 'A-002',
  department: 'Direction des routes',
};

const DOC_TEXT = {
  id: 'd1',
  title: 'Organisation de la direction des routes',
  kind: 'decree',
  reference: 'Décret n° 2026-123',
  summary: 'Fixe l’organisation de la direction des routes.',
  signedOn: '2026-02-10',
  effectiveOn: '2026-03-01',
  status: 'in_force',
  publishedAt: '2026-03-01T09:00:00.000Z',
  updatedAt: '2026-03-01T09:00:00.000Z',
  file: { name: 'decret.pdf', extension: 'pdf', size: 20480, scanStatus: 'clean' },
};
const DOC_DETAIL = {
  ...DOC_TEXT,
  downloads: 4,
  replaces: { id: 'd0', title: 'Ancien décret', reference: 'Décret n° 2019-9', status: 'repealed' },
  replacedBy: null,
  abilities: { manage: true },
};

const SUPPORT_TICKET = {
  id: 't1',
  reference: 'S-2026-0001',
  title: 'Imprimante du couloir',
  category: 'workstation',
  urgency: 'high',
  status: 'in_progress',
  requester: { id: 'u-9', firstName: 'Moussa', lastName: 'Fall' },
  assignee: { id: 'u-1', firstName: 'Awa', lastName: 'Diop' },
  createdAt: '2026-11-20T09:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
};
const SUPPORT_DETAIL = {
  ...SUPPORT_TICKET,
  description: 'Elle ne répond plus depuis ce matin.',
  resolvedAt: null,
  closedAt: null,
  messages: [
    {
      id: 'm1',
      author: { id: 'u-1', firstName: 'Awa', lastName: 'Diop' },
      body: 'Nous regardons.',
      internal: false,
      createdAt: '2026-11-20T10:00:00.000Z',
    },
    {
      id: 'm2',
      author: { id: 'u-1', firstName: 'Awa', lastName: 'Diop' },
      body: 'Probablement le bac de toner.',
      internal: true,
      createdAt: '2026-11-20T10:05:00.000Z',
    },
  ],
  attachments: [
    { id: 'a1', name: 'erreur.png', extension: 'png', size: 2048, scanStatus: 'clean' },
  ],
  abilities: { reply: true, close: true, manage: true },
};

const notificationsSeed = () => [
  {
    id: 'n-1',
    type: 'news.published',
    content: 'Nouvelle annonce : « Mise à jour de la politique d’usage du matériel informatique »',
    link: '/actualites/p-1',
    read: false,
    createdAt: '2026-11-05T09:30:00.000Z',
  },
  {
    id: 'n-2',
    type: 'news.submitted',
    content:
      '« Atelier de sensibilisation à la cybersécurité » est soumise à validation par Moussa Fall.',
    link: '/actualites/s-1',
    read: true,
    createdAt: '2026-11-05T08:00:00.000Z',
  },
];

/**
 * Simule l'API pour tester l'interface seule (le parcours avec la vraie API est dans fullstack.spec.ts).
 * `authenticated: false` démarre en visiteur non connecté (lecture libre, AD-11) ; `mustChangePassword` simule un compte provisoire.
 */
export async function mockApi(
  page: Page,
  opts: { authenticated?: boolean; mustChangePassword?: boolean } = {},
) {
  const state = {
    authenticated: opts.authenticated ?? true,
    mustChangePassword: opts.mustChangePassword ?? false,
    /** Modules désactivés par l'administrateur pendant le test. */
    disabled: new Set<string>(),
  };
  const menu = () => ADMIN_MENU.filter((i) => !state.disabled.has(i.id));
  const modules = () =>
    ADMIN_DATA.modules.map((m) => ({
      ...m,
      enabled: m.comingSoon ? false : !state.disabled.has(m.id),
    }));
  const profile = () => ({
    ...ADMIN_PROFILE,
    permissions: PERMISSIONS,
    mustChangePassword: state.mustChangePassword,
  });
  const news = newsBackend();
  const documents = documentsBackend(() => state.authenticated);
  let notifications = notificationsSeed();
  const json = (status: number, body: unknown) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });

  await page.route('**/api/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    const key = `${route.request().method()} ${pathname.replace(/^\/api/, '')}`;
    const apiPath = pathname.replace(/^\/api/, '');
    const url = new URL(route.request().url());
    const method = route.request().method();
    // Module Actualités : faux serveur à états.
    if (apiPath.startsWith('/news') && state.authenticated) {
      const body =
        method === 'GET'
          ? null
          : (route.request().postDataJSON() as Record<string, unknown> | null);
      const result = news(method, apiPath, url.searchParams, body);
      if (result)
        return result[0] === 204
          ? route.fulfill({ status: 204 })
          : route.fulfill(json(result[0], result[1]));
    }
    // Module Partage de données : faux serveur à états (lecture libre comprise).
    if (apiPath.startsWith('/documents')) {
      const result = documents(
        method,
        apiPath,
        url.searchParams,
        method === 'GET' ? null : (route.request().postData() ?? null),
      );
      if (result) {
        if (result[2] === 'file') {
          return route.fulfill({
            status: 200,
            contentType: 'application/pdf',
            headers: { 'Content-Disposition': 'attachment; filename="document.pdf"' },
            body: result[1] as Buffer,
          });
        }
        return result[0] === 204
          ? route.fulfill({ status: 204 })
          : route.fulfill(json(result[0], result[1]));
      }
    }
    const readNotification = /^POST \/notifications\/([^/]+)\/read$/.exec(`${method} ${apiPath}`);
    if (readNotification) {
      notifications = notifications.map((n) =>
        n.id === readNotification[1] ? { ...n, read: true } : n,
      );
      return route.fulfill({ status: 204 });
    }
    const moduleMatch = /^PATCH \/admin\/modules\/([a-z-]+)$/.exec(key);
    if (moduleMatch) {
      const id = moduleMatch[1]!;
      const { enabled } = route.request().postDataJSON() as { enabled?: boolean };
      if (enabled === false) state.disabled.add(id);
      if (enabled === true) state.disabled.delete(id);
      return route.fulfill(
        json(
          200,
          modules().find((m) => m.id === id),
        ),
      );
    }
    switch (key) {
      case 'GET /auth/me':
        return route.fulfill(
          state.authenticated ? json(200, profile()) : json(401, { message: 'Connexion requise.' }),
        );
      case 'POST /auth/login': {
        const body = route.request().postDataJSON() as { password?: string };
        if (body.password !== GOOD_PASSWORD)
          return route.fulfill(
            json(401, {
              message: 'Identifiant ou mot de passe incorrect, ou compte temporairement bloqué.',
            }),
          );
        state.authenticated = true;
        return route.fulfill(json(200, profile()));
      }
      case 'POST /auth/logout':
        state.authenticated = false;
        return route.fulfill({ status: 204 });
      case 'POST /auth/change-password':
        state.mustChangePassword = false;
        return route.fulfill({ status: 204 });
      case 'GET /menu':
        return route.fulfill(
          json(200, {
            items: state.authenticated
              ? menu()
              : VISITOR_MENU.filter((i) => !state.disabled.has(i.id)),
          }),
        );
      case 'GET /home':
        return route.fulfill(json(200, state.authenticated ? HOME_DATA : VISITOR_HOME));
      case 'GET /notifications':
        return route.fulfill(
          json(200, {
            items: notifications,
            total: notifications.length,
            unread: notifications.filter((n) => !n.read).length,
            page: 1,
            pageSize: 10,
          }),
        );
      case 'POST /notifications/read-all':
        notifications = notifications.map((n) => ({ ...n, read: true }));
        return route.fulfill({ status: 204 });
      case 'GET /admin/modules':
        return route.fulfill(json(200, { items: modules() }));
      case 'GET /admin/roles':
        return route.fulfill(json(200, { items: ADMIN_DATA.roles }));
      case 'GET /admin/permissions':
        return route.fulfill(json(200, { items: ADMIN_DATA.permissions }));
      case 'GET /admin/departments':
        return route.fulfill(json(200, { items: ADMIN_DATA.departments }));
      case 'GET /admin/users':
        return route.fulfill(
          json(200, {
            items: ADMIN_DATA.users,
            total: ADMIN_DATA.users.length,
            page: 1,
            pageSize: 25,
          }),
        );
      case 'POST /admin/users':
        return route.fulfill(
          json(201, { user: ADMIN_DATA.users[0], provisionalPassword: 'Provisoire-e2e-2026' }),
        );
      case 'GET /admin/audit':
        return route.fulfill(
          json(200, {
            items: ADMIN_DATA.audit,
            total: ADMIN_DATA.audit.length,
            page: 1,
            pageSize: 25,
          }),
        );
      case 'GET /admin/files':
        return route.fulfill(
          json(200, {
            items: [
              {
                id: 'f-1',
                name: 'virus.txt',
                size: 68,
                scanStatus: 'infected',
                scanResult: 'Eicar-Test-Signature',
                ownerModule: 'documents',
                createdAt: '2026-11-05T09:30:15.000Z',
              },
            ],
            total: 1,
            page: 1,
            pageSize: 25,
          }),
        );
      case 'GET /tools/categories':
        return route.fulfill(
          json(200, {
            items: [
              { id: 'c-office', name: 'Bureautique', sortOrder: 10, tools: 1 },
              { id: 'c-sec', name: 'Sécurité', sortOrder: 20, tools: 1 },
            ],
          }),
        );
      case 'GET /tools':
        return route.fulfill(
          json(200, {
            items: [
              {
                id: 't-pack',
                name: 'Poste de travail standard',
                abbreviation: 'PTS',
                categoryId: 'c-office',
                description: 'L’ensemble des outils de base pour un nouveau poste.',
                platforms: ['Windows'],
                featured: true,
                active: true,
                downloads: 3,
                latest: {
                  id: 'v-1',
                  version: '2026.1',
                  name: 'pack-poste.zip',
                  size: 52_000_000,
                  sha256: 'a'.repeat(64),
                  publishedAt: '2026-11-05T09:00:00.000Z',
                  scanStatus: 'clean',
                },
              },
              {
                id: 't-zip',
                name: '7-Zip',
                abbreviation: '7z',
                categoryId: 'c-office',
                description: 'Compression et décompression d’archives.',
                platforms: ['Windows', 'Linux'],
                featured: false,
                active: true,
                downloads: 0,
                latest: {
                  id: 'v-2',
                  version: '23.01',
                  name: '7z-setup.exe',
                  size: 1_500_000,
                  sha256: 'b'.repeat(64),
                  publishedAt: '2026-11-05T09:00:00.000Z',
                  scanStatus: 'clean',
                },
              },
            ],
          }),
        );
      case 'GET /tools/requests':
        return route.fulfill(
          json(200, {
            items: [
              {
                id: 'r-1',
                title: 'Éditeur de PDF',
                justification: 'Pour annoter les dossiers de la direction.',
                status: 'received',
                response: null,
                requester: 'Moussa Fall',
                createdAt: '2026-11-05T09:00:00.000Z',
                updatedAt: '2026-11-05T09:00:00.000Z',
              },
            ],
            total: 1,
            page: 1,
            pageSize: 25,
          }),
        );
      case 'GET /statistics/me':
        return route.fulfill(json(200, { manage: true, administer: true }));
      case 'GET /statistics/publications':
        return route.fulfill(json(200, { items: [STAT], total: 1, page: 1, pageSize: 10 }));
      case 'GET /statistics/years':
        return route.fulfill(json(200, { items: [2025] }));
      case 'GET /statistics/publications/s1':
        return route.fulfill(json(200, { ...STAT, downloads: 3, abilities: { manage: true } }));
      case 'GET /statistics/managers':
        return route.fulfill(json(200, { items: [STAT_MANAGER] }));
      case 'GET /documentation/texts':
        return route.fulfill(json(200, { items: [DOC_TEXT], total: 1, page: 1, pageSize: 10 }));
      case 'GET /documentation/years':
        return route.fulfill(json(200, { items: [2026, 2019] }));
      case 'GET /documentation/texts/d1':
        return route.fulfill(json(200, DOC_DETAIL));
      case 'GET /support/tickets':
        return route.fulfill(
          json(200, { items: [SUPPORT_TICKET], total: 1, page: 1, pageSize: 10 }),
        );
      case 'GET /support/tickets/t1':
        return route.fulfill(json(200, SUPPORT_DETAIL));
      case 'GET /support/assignees':
        return route.fulfill(
          json(200, { items: [{ id: 'u-1', firstName: 'Awa', lastName: 'Diop' }] }),
        );
      case 'GET /training/courses': {
        return route.fulfill(
          json(200, {
            total: 1,
            page: 1,
            pageSize: 20,
            themes: ['Bureautique'],
            items: [
              {
                id: 'c1',
                title: 'Excel avancé',
                description: 'Tableaux croisés dynamiques et formules.',
                audience: 'Agents',
                duration: '2 jours',
                mode: 'onsite',
                location: 'Salle Baobab',
                instructor: 'M. Ndiaye',
                theme: 'Bureautique',
                active: true,
                nextSession: '2030-03-04T09:00:00.000Z',
              },
            ],
          }),
        );
      }
      case 'GET /training/courses/c1':
        return route.fulfill(
          json(200, {
            id: 'c1',
            title: 'Excel avancé',
            description: 'Tableaux croisés dynamiques et formules.',
            audience: 'Agents',
            duration: '2 jours',
            mode: 'onsite',
            location: 'Salle Baobab',
            instructor: 'M. Ndiaye',
            theme: 'Bureautique',
            active: true,
            sessions: [
              {
                id: 's1',
                startsAt: '2030-03-04T09:00:00.000Z',
                endsAt: '2030-03-04T17:00:00.000Z',
                deadline: '2030-03-01T09:00:00.000Z',
                capacity: 10,
                taken: 4,
                waiting: 0,
                state: 'open',
                mine: null,
              },
              {
                id: 's2',
                startsAt: '2030-04-04T09:00:00.000Z',
                endsAt: '2030-04-04T17:00:00.000Z',
                deadline: '2030-04-01T09:00:00.000Z',
                capacity: 5,
                taken: 5,
                waiting: 2,
                state: 'full',
                mine: { status: 'waitlist', position: 2 },
              },
            ],
          }),
        );
      case 'GET /training/sessions/s1/enrollments':
        return route.fulfill(
          json(200, {
            session: {
              id: 's1',
              course: 'Excel avancé',
              startsAt: '2020-03-04T09:00:00.000Z',
              endsAt: '2020-03-04T17:00:00.000Z',
              capacity: 10,
              started: true,
            },
            items: [
              {
                userId: 'u1',
                firstName: 'Awa',
                lastName: 'DIOP',
                email: 'awa@example.test',
                department: 'DSSI',
                status: 'enrolled',
              },
              {
                userId: 'u2',
                firstName: 'Moussa',
                lastName: 'FALL',
                email: 'moussa@example.test',
                department: null,
                status: 'waitlist',
              },
            ],
          }),
        );
      case 'GET /rooms': {
        return route.fulfill(
          json(200, {
            items: [
              {
                id: 'r1',
                name: 'Salle Baobab',
                building: 'Bâtiment A',
                floor: '1er',
                capacity: 12,
                equipment: ['projector'],
                active: true,
              },
              {
                id: 'r2',
                name: 'Salle Sahel',
                building: 'Bâtiment B',
                floor: '',
                capacity: 6,
                equipment: [],
                active: true,
              },
            ],
          }),
        );
      }
      case 'GET /rooms/availability': {
        const date = new URL(route.request().url()).searchParams.get('date') ?? '2030-03-04';
        const room = (id: string, name: string, capacity: number, busy: unknown[]) => ({
          id,
          name,
          building: 'Bâtiment A',
          floor: '',
          capacity,
          equipment: [],
          active: true,
          busy,
        });
        return route.fulfill(
          json(200, {
            date,
            openHour: 8,
            closeHour: 18,
            maxHours: 4,
            slotMinutes: 30,
            rooms: [
              room('r1', 'Salle Baobab', 12, [
                {
                  id: 'b1',
                  title: 'Comité',
                  requester: 'Awa Diop',
                  mine: true,
                  startsAt: `${date}T09:00:00.000Z`,
                  endsAt: `${date}T10:00:00.000Z`,
                },
              ]),
              room('r2', 'Salle Sahel', 6, [
                { mine: false, startsAt: `${date}T08:00:00.000Z`, endsAt: `${date}T09:00:00.000Z` },
              ]),
            ],
          }),
        );
      }
      case 'GET /rooms/bookings/mine':
        return route.fulfill(
          json(200, {
            items: [
              {
                id: 'b1',
                roomId: 'r1',
                room: { id: 'r1', name: 'Salle Baobab', building: 'Bâtiment A' },
                title: 'Comité',
                startsAt: '2099-03-04T09:00:00.000Z',
                endsAt: '2099-03-04T10:00:00.000Z',
                attendees: 5,
                status: 'confirmed',
              },
            ],
          }),
        );
      case 'GET /directory/departments':
        return route.fulfill(
          json(200, {
            items: [{ id: 'd-1', code: 'DSSI', name: 'Direction des systèmes d’information' }],
          }),
        );
      case 'GET /directory':
        return route.fulfill(
          json(200, {
            total: 2,
            page: 1,
            pageSize: 25,
            items: [
              {
                id: 'u1',
                firstName: 'Awa',
                lastName: 'DIOP',
                email: 'awa.diop@example.test',
                department: {
                  id: 'd-1',
                  code: 'DSSI',
                  name: 'Direction des systèmes d’information',
                },
              },
              {
                id: 'u2',
                firstName: 'Moussa',
                lastName: 'FALL',
                email: 'moussa.fall@example.test',
                department: null,
              },
            ],
          }),
        );
      case 'GET /applications/domains':
        return route.fulfill(
          json(200, {
            items: [
              { id: 'd-adm', name: 'Administration', sortOrder: 10, applications: 2 },
              { id: 'd-rh', name: 'Ressources humaines', sortOrder: 20, applications: 1 },
            ],
          }),
        );
      case 'GET /applications': {
        const app = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
          id,
          name,
          abbreviation: name.slice(0, 3).toUpperCase(),
          domainId: 'd-adm',
          description: `Description de ${name}.`,
          service: 'DSSI',
          status: 'production',
          guideUrl: null,
          sortOrder: 10,
          visible: true,
          url: 'https://app.intranet.example.test/',
          clicks: 0,
          ...extra,
        });
        return route.fulfill(
          json(200, {
            items: [
              app('a-1', 'Gestion du courrier', {
                guideUrl: 'https://docs.intranet.example.test/c.pdf',
              }),
              app('a-2', 'Congés et absences', { domainId: 'd-rh', status: 'test' }),
              app('a-3', 'Parc informatique', { status: 'maintenance' }),
            ],
          }),
        );
      }
      case 'GET /applications/ideas':
        return route.fulfill(
          json(200, {
            items: [
              {
                id: 'i-1',
                title: 'Suivi des missions',
                description: 'Pour suivre les ordres de mission de bout en bout.',
                status: 'received',
                response: null,
                author: 'Moussa Fall',
                createdAt: '2026-11-05T09:00:00.000Z',
                updatedAt: '2026-11-05T09:00:00.000Z',
              },
            ],
            total: 1,
            page: 1,
            pageSize: 25,
          }),
        );
      case 'GET /search':
        return route.fulfill(
          json(200, {
            query: 'budget',
            page: 1,
            pageSize: 25,
            total: 2,
            groups: [
              {
                type: 'news',
                label: 'Actualités et annonces',
                total: 1,
                hits: [
                  {
                    id: 'p-1',
                    title: 'Budget 2027 de la direction',
                    excerpt: '… le budget de la direction …',
                    link: '/actualites/p-1',
                    date: '2026-11-05T09:00:00.000Z',
                    meta: 'Notes de service',
                  },
                ],
              },
              {
                type: 'documents',
                label: 'Partage de données',
                total: 1,
                hits: [
                  {
                    id: 'f-1',
                    title: 'budget.xlsx',
                    excerpt: '',
                    link: '/documents/fichiers/f-1',
                    meta: 'Direction des routes',
                  },
                ],
              },
            ],
          }),
        );
      case 'GET /admin/settings':
        return route.fulfill(
          json(200, {
            ministryName: 'Ministère des Infrastructures, des Transports Terrestres et Aériens',
            sessionIdleMinutes: 30,
            maxFileSizeMb: 100,
            allowedExtensions: ['pdf', 'docx', 'xlsx'],
            availableExtensions: [
              { extension: 'pdf', family: 'document' },
              { extension: 'docx', family: 'document' },
              { extension: 'xlsx', family: 'spreadsheet' },
              { extension: 'csv', family: 'data' },
            ],
            maxFileSizeCeilingMb: 200,
            logo: null,
          }),
        );
      case 'GET /admin/audit/actions':
        return route.fulfill(json(200, { items: ['auth.login', 'user.created'] }));
      default:
        return route.fulfill(json(404, { message: `Route non simulée : ${key}` }));
    }
  });
  return state;
}
