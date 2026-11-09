import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../../core/api/client';
import { ADMIN_PROFILE, VISITOR_MENU } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';
import { formatSize } from './common';
import type { FileSummary, Listing, Space } from './types';

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(undefined);
});

const CONTRIBUTOR = {
  ...ADMIN_PROFILE,
  roles: ['agent', 'contributor'],
  permissions: ['documents.read', 'documents.upload'],
};

const space = (id: string, name: string, extra: Partial<Space> = {}): Space => ({
  id,
  name,
  departmentId: `d-${id}`,
  common: false,
  active: true,
  mine: false,
  canContribute: false,
  accessLevels: ['ministry', 'department', 'restricted'],
  ...extra,
});
const SPACES = [
  space('cab', 'Cabinet et Secrétariat général'),
  space('dr', 'Direction des routes', { mine: true, canContribute: true }),
];
const file = (id: string, name: string, extra: Partial<FileSummary> = {}): FileSummary => ({
  id,
  name,
  extension: name.split('.').pop()!,
  family: 'document',
  size: 1_500_000,
  owner: { id: 'u-9', name: 'Moussa Fall' },
  updatedAt: '2026-11-05T09:00:00.000Z',
  accessLevel: 'ministry',
  available: true,
  version: 1,
  spaceId: 'dr',
  folderId: null,
  ...extra,
});
const listing = (items: FileSummary[], extra: Partial<Listing['space']> = {}): Listing => ({
  space: {
    id: 'dr',
    name: 'Direction des routes',
    common: false,
    canContribute: true,
    accessLevels: ['ministry', 'department', 'restricted'],
    ...extra,
  },
  breadcrumb: [],
  folders: [{ id: 'fo', name: 'Marchés 2026', updatedAt: '2026-11-04T09:00:00.000Z' }],
  items,
  total: items.length,
  page: 1,
  pageSize: 25,
});

describe('tailles de fichier', () => {
  it('s’affichent en o, Ko, Mo avec la virgule française', () => {
    expect(formatSize(512)).toBe('512 o');
    expect(formatSize(1_500)).toBe('1,5 Ko');
    expect(formatSize(1_500_000)).toBe('1,4 Mo');
    expect(formatSize(250 * 1024 * 1024)).toBe('250 Mo');
  });
});

describe('Partage de données — bibliothèque (EF-30, EF-31)', () => {
  it('ouvre l’espace de la direction de l’agent et liste dossiers puis fichiers, avec téléchargement', async () => {
    const calls = mockApi({
      ...signedIn(CONTRIBUTOR),
      'GET /documents/spaces': ok({ items: SPACES }),
      'GET /documents/spaces/dr/files': ok(
        listing([
          file('a', 'Procédure VPN.pdf'),
          file('b', 'Budget.xlsx', {
            accessLevel: 'department',
            available: false,
            status: 'pending',
            owner: { id: ADMIN_PROFILE.id, name: 'Awa Diop' },
          }),
        ]),
      ),
    });
    renderApp('/documents');
    expect(await screen.findByRole('link', { name: 'Procédure VPN.pdf' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Direction des routes' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Marchés 2026' })).toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    expect(within(rows[2]!).getByText('1,4 Mo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Télécharger Procédure VPN.pdf' })).toHaveAttribute(
      'href',
      '/api/documents/files/a/download',
    );
    // Fichier en attente d'analyse : pas de téléchargement, état visible pour son déposant.
    expect(screen.queryByRole('link', { name: 'Télécharger Budget.xlsx' })).not.toBeInTheDocument();
    expect(screen.getByText('Analyse antivirus en cours')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/documents/spaces/dr/files')!.query.get('sort')).toBe(
      'updatedAt',
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'Glissez vos fichiers ici' }),
    ).toBeInTheDocument();
  });

  it('transmet le filtre par type et le tri à l’API', async () => {
    const calls = mockApi({
      ...signedIn(CONTRIBUTOR),
      'GET /documents/spaces': ok({ items: SPACES }),
      'GET /documents/spaces/dr/files': ok(listing([file('a', 'Budget.xlsx')])),
    });
    const user = userEvent.setup();
    renderApp('/documents/espaces/dr');
    await user.click(await screen.findByRole('button', { name: 'Tableurs' }));
    await user.click(screen.getByRole('button', { name: 'Trier par Propriétaire' }));
    const last = calls.filter((c) => c.path === '/documents/spaces/dr/files').at(-1)!;
    expect(last.query.get('type')).toBe('spreadsheet');
    expect(last.query.get('sort')).toBe('owner');
    expect(last.query.get('order')).toBe('asc');
    expect(screen.getByRole('button', { name: 'Tableurs' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('sans droit de dépôt dans l’espace : ni dépôt ni nouveau dossier', async () => {
    mockApi({
      ...signedIn(CONTRIBUTOR),
      'GET /documents/spaces': ok({ items: SPACES }),
      'GET /documents/spaces/cab/files': ok(
        listing([file('a', 'Note.pdf')], { canContribute: false }),
      ),
    });
    renderApp('/documents/espaces/cab');
    expect(await screen.findByRole('link', { name: 'Note.pdf' })).toBeInTheDocument();
    expect(screen.queryByText('Glissez vos fichiers ici')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nouveau dossier' })).not.toBeInTheDocument();
  });

  it('visiteur non connecté : message pour se connecter quand rien n’est ouvert à tous', async () => {
    mockApi({
      'GET /auth/me': () => ({ status: 401, body: { message: 'Connexion requise.' } }),
      'GET /menu': ok({ items: VISITOR_MENU }),
      'GET /documents/spaces': ok({
        items: SPACES.map((x) => ({ ...x, canContribute: false, mine: false })),
      }),
      'GET /documents/spaces/cab/files': ok({
        ...listing([], { canContribute: false }),
        folders: [],
      }),
    });
    renderApp('/documents');
    expect(
      await screen.findByText(/Connectez-vous pour voir les fichiers de votre direction/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Mes fichiers' })).not.toBeInTheDocument();
  });
});
