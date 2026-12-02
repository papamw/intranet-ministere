import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../api/client';
import { VISITOR_MENU } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(undefined);
});

const hit = (id: string, title: string, extra: object = {}) => ({
  id,
  title,
  excerpt: '',
  link: `/documents/fichiers/${id}`,
  ...extra,
});
const RESULTS = {
  query: 'budget',
  page: 1,
  pageSize: 25,
  total: 8,
  groups: [
    {
      type: 'news',
      label: 'Actualités et annonces',
      total: 1,
      hits: [
        hit('n1', 'Budget 2027', {
          link: '/actualites/n1',
          excerpt: '… le budget de la direction …',
          date: '2026-11-05T09:00:00.000Z',
          meta: 'Notes de service',
        }),
      ],
    },
    {
      type: 'documents',
      label: 'Partage de données',
      total: 7,
      hits: [hit('d1', 'budget.xlsx', { meta: 'Direction des routes' })],
    },
  ],
};

describe('recherche globale (EF-04)', () => {
  it('groupe les résultats par type, avec extrait, date et lien vers le contenu', async () => {
    mockApi({ ...signedIn(), 'GET /search': ok(RESULTS) });
    renderApp('/recherche?q=budget');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Résultats pour « budget »' }),
    ).toBeInTheDocument();
    const news = await screen.findByRole('region', { name: /Actualités et annonces/ });
    const link = within(news).getByRole('link', { name: 'Budget 2027' });
    expect(link).toHaveAttribute('href', '/actualites/n1');
    expect(within(news).getByText('Notes de service · 05/11/2026')).toBeInTheDocument();
    expect(within(news).getByText('… le budget de la direction …')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('8 résultats');
    // Un groupe plus long que l'aperçu propose d'en voir tous les résultats.
    expect(
      screen.getByRole('link', { name: /Voir les 7 résultats : Partage de données/ }),
    ).toHaveAttribute('href', '/recherche?q=budget&type=documents');
  });

  it('la barre du haut lance la recherche avec Entrée', async () => {
    const calls = mockApi({ ...signedIn(), 'GET /search': ok(RESULTS) });
    const user = userEvent.setup();
    renderApp('/');
    await user.type(await screen.findByRole('searchbox', { name: 'Recherche' }), 'budget{Enter}');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Résultats pour « budget »' }),
    ).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/search')!.query.get('q')).toBe('budget');
  });

  it('dit quand il n’y a rien, et conseille', async () => {
    mockApi({
      ...signedIn(),
      'GET /search': ok({ query: 'zzzz', page: 1, pageSize: 25, total: 0, groups: [] }),
    });
    renderApp('/recherche?q=zzzz');
    expect(await screen.findByText('Aucun résultat pour « zzzz ».')).toBeInTheDocument();
    expect(screen.getByText(/Vérifiez l’orthographe/)).toBeInTheDocument();
  });

  it('refuse sans appeler le serveur une recherche de moins de 2 caractères', async () => {
    const calls = mockApi(signedIn());
    renderApp('/recherche?q=a');
    expect(await screen.findByText(/Saisissez au moins 2 caractères/)).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/search')).toBe(false);
  });

  it('signale un type de contenu indisponible sans perdre les autres', async () => {
    mockApi({
      ...signedIn(),
      'GET /search': ok({
        ...RESULTS,
        groups: [
          RESULTS.groups[0],
          { type: 'tools', label: 'Outils informatiques', total: 0, hits: [], unavailable: true },
        ],
      }),
    });
    renderApp('/recherche?q=budget');
    expect(await screen.findByRole('link', { name: 'Budget 2027' })).toBeInTheDocument();
    expect(screen.getByText(/n’a pas pu être consultée/)).toBeInTheDocument();
  });

  it('un type précis est paginé et propose de revenir à tous les types', async () => {
    const calls = mockApi({
      ...signedIn(),
      'GET /search': ok({ ...RESULTS, total: 7, groups: [RESULTS.groups[1]] }),
    });
    const user = userEvent.setup();
    renderApp('/recherche?q=budget&type=documents');
    expect(
      await screen.findByRole('link', { name: 'Revenir à tous les types' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(
      calls
        .filter((c) => c.path === '/search')
        .at(-1)!
        .query.get('type'),
    ).toBe('documents');
  });

  it('un visiteur peut chercher (lecture libre, AD-11)', async () => {
    mockApi({
      'GET /auth/me': () => ({ status: 401, body: { message: 'Connexion requise.' } }),
      'GET /menu': ok({ items: VISITOR_MENU }),
      'GET /search': ok(RESULTS),
    });
    renderApp('/recherche?q=budget');
    expect(await screen.findByRole('link', { name: 'Budget 2027' })).toBeInTheDocument();
  });
});
