import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../../core/api/client';
import { ADMIN_PROFILE, VISITOR_MENU } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';
import type { Category, Tool, ToolRequest } from './types';

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(undefined);
});

const AGENT = {
  ...ADMIN_PROFILE,
  roles: ['agent'],
  permissions: ['tools.read', 'tools.request'],
};
const ADMIN = {
  ...AGENT,
  roles: ['admin', 'agent'],
  permissions: [...AGENT.permissions, 'tools.manage'],
};

const SHA = 'a'.repeat(64);
const CATEGORIES: Category[] = [
  { id: 'c-office', name: 'Bureautique', sortOrder: 10, tools: 2 },
  { id: 'c-sec', name: 'Sécurité', sortOrder: 20, tools: 1 },
];
const tool = (id: string, name: string, extra: Partial<Tool> = {}): Tool => ({
  id,
  name,
  abbreviation: name.slice(0, 2).toUpperCase(),
  categoryId: 'c-office',
  description: `Description de ${name}.`,
  platforms: ['Windows', 'Linux'],
  featured: false,
  active: true,
  latest: {
    id: `v-${id}`,
    version: '23.01',
    name: `${name}-setup.exe`,
    size: 1_500_000,
    sha256: SHA,
    publishedAt: '2026-11-05T09:00:00.000Z',
  },
  ...extra,
});
const TOOLS = [
  tool('pack', 'Poste de travail standard', { featured: true }),
  tool('zip', '7-Zip'),
  tool('av', 'Agent antivirus', { categoryId: 'c-sec' }),
];
const request = (extra: Partial<ToolRequest> = {}): ToolRequest => ({
  id: 'r-1',
  title: 'Éditeur de PDF',
  justification: 'Pour annoter les dossiers.',
  status: 'received',
  response: null,
  requester: 'Awa DIOP',
  createdAt: '2026-11-05T09:00:00.000Z',
  updatedAt: '2026-11-05T09:00:00.000Z',
  ...extra,
});

const catalog = (profile: object = AGENT) => ({
  ...signedIn(profile),
  'GET /tools': ok({ items: TOOLS }),
  'GET /tools/categories': ok({ items: CATEGORIES }),
});

describe('catalogue d’outils (EF-40, EF-41, EF-42, EF-43)', () => {
  it('montre le pack recommandé, les cartes avec plateformes, version et taille', async () => {
    mockApi(catalog());
    renderApp('/outils');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Outils informatiques' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Poste de travail standard' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Télécharger le pack' })).toHaveAttribute(
      'href',
      '/api/tools/pack/download',
    );
    const card = screen.getByRole('article', { name: '7-Zip' });
    expect(within(card).getByText('Windows, Linux · version 23.01 · 1,4 Mo')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Télécharger 7-Zip' })).toHaveAttribute(
      'href',
      '/api/tools/zip/download',
    );
  });

  it('filtre par catégorie en interrogeant le serveur', async () => {
    const calls = mockApi(catalog());
    const user = userEvent.setup();
    renderApp('/outils');
    await user.click(await screen.findByRole('button', { name: 'Sécurité' }));
    expect(screen.getByRole('button', { name: 'Sécurité' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(calls.some((c) => c.path === '/tools' && c.query.get('category') === 'c-sec')).toBe(
      true,
    );
  });

  it('affiche l’empreinte SHA-256 avec les commandes certutil et sha256sum', async () => {
    mockApi(catalog());
    const user = userEvent.setup();
    renderApp('/outils');
    const card = await screen.findByRole('article', { name: '7-Zip' });
    const toggle = within(card).getByRole('button', { name: 'Empreinte SHA-256' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(card).getByText(SHA)).toBeInTheDocument();
    expect(within(card).getByText('certutil -hashfile 7-Zip-setup.exe SHA256')).toBeInTheDocument();
    expect(within(card).getByText('sha256sum 7-Zip-setup.exe')).toBeInTheDocument();
  });

  it('un visiteur non connecté télécharge et voit l’empreinte, comme tout le monde', async () => {
    mockApi({
      'GET /auth/me': () => ({ status: 401, body: { message: 'Connexion requise.' } }),
      'GET /menu': ok({ items: VISITOR_MENU }),
      'GET /tools': ok({ items: TOOLS }),
      'GET /tools/categories': ok({ items: CATEGORIES }),
    });
    renderApp('/outils');
    const card = await screen.findByRole('article', { name: '7-Zip' });
    expect(within(card).getByRole('link', { name: 'Télécharger 7-Zip' })).toHaveAttribute(
      'href',
      '/api/tools/zip/download',
    );
    expect(within(card).queryByRole('link', { name: /Se connecter/ })).not.toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Empreinte SHA-256' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Télécharger le pack' })).toHaveAttribute(
      'href',
      '/api/tools/pack/download',
    );
  });

  it('une carte sans version saine n’offre pas de téléchargement', async () => {
    mockApi({
      ...catalog(),
      'GET /tools': ok({ items: [tool('new', 'Nouveau', { latest: null })] }),
    });
    renderApp('/outils');
    const card = await screen.findByRole('article', { name: 'Nouveau' });
    expect(within(card).queryByRole('link')).not.toBeInTheDocument();
    expect(within(card).getByText(/Aucune version disponible/)).toBeInTheDocument();
  });
});

describe('demandes de logiciel (EF-45)', () => {
  it('un agent envoie une demande avec le jeton CSRF', async () => {
    const calls = mockApi({
      ...catalog(),
      'GET /tools/requests': ok({ items: [], total: 0, page: 1, pageSize: 25 }),
      'POST /tools/requests': () => ({ status: 201, body: request() }),
    });
    const user = userEvent.setup();
    renderApp('/outils/demandes');
    await user.type(await screen.findByLabelText('Logiciel souhaité'), 'Éditeur de PDF');
    await user.type(
      screen.getByLabelText('Pourquoi en avez-vous besoin ?'),
      'Pour annoter les dossiers.',
    );
    await user.click(screen.getByRole('button', { name: 'Envoyer la demande' }));
    expect(await screen.findByText('Votre demande a été envoyée à la DSSI.')).toBeInTheDocument();
    const sent = calls.find((c) => c.method === 'POST' && c.path === '/tools/requests')!;
    expect(sent.body).toEqual({
      title: 'Éditeur de PDF',
      justification: 'Pour annoter les dossiers.',
    });
    expect(sent.headers.get('X-CSRF-Token')).toBe(ADMIN_PROFILE.csrfToken);
  });

  it('l’agent voit la réponse de la DSSI mais pas de formulaire de réponse', async () => {
    mockApi({
      ...catalog(),
      'GET /tools/requests': ok({
        items: [request({ status: 'accepted', response: 'Ajouté le mois prochain.' })],
        total: 1,
        page: 1,
        pageSize: 25,
      }),
    });
    renderApp('/outils/demandes');
    const item = await screen.findByRole('article', { name: 'Éditeur de PDF' });
    expect(within(item).getByText('Acceptée')).toBeInTheDocument();
    expect(within(item).getByText('Ajouté le mois prochain.')).toBeInTheDocument();
    expect(
      within(item).queryByRole('button', { name: 'Enregistrer la réponse' }),
    ).not.toBeInTheDocument();
  });

  it('l’administrateur change le statut et répond', async () => {
    const calls = mockApi({
      ...catalog(ADMIN),
      'GET /tools/requests': ok({ items: [request()], total: 1, page: 1, pageSize: 25 }),
      'PATCH /tools/requests/r-1': () => ({ body: request({ status: 'studying' }) }),
    });
    const user = userEvent.setup();
    renderApp('/outils/demandes');
    const item = await screen.findByRole('article', { name: 'Éditeur de PDF' });
    await user.selectOptions(within(item).getByLabelText('Statut'), 'studying');
    await user.type(within(item).getByLabelText('Réponse'), 'Nous étudions la licence.');
    await user.click(within(item).getByRole('button', { name: 'Enregistrer la réponse' }));
    expect(await screen.findByText('Réponse enregistrée.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({
      status: 'studying',
      response: 'Nous étudions la licence.',
    });
  });

  it('un visiteur est invité à se connecter', async () => {
    mockApi({
      'GET /auth/me': () => ({ status: 401, body: { message: 'Connexion requise.' } }),
      'GET /menu': ok({ items: VISITOR_MENU }),
    });
    renderApp('/outils/demandes');
    expect(
      await screen.findByText('Connectez-vous pour accéder à cette page.'),
    ).toBeInTheDocument();
  });
});

describe('gestion du catalogue (EF-44, ES-06)', () => {
  it('un agent ne voit pas l’onglet de gestion et revient au catalogue', async () => {
    mockApi(catalog());
    renderApp('/outils/gestion');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Outils informatiques' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Gérer le catalogue' })).not.toBeInTheDocument();
  });

  it('l’administrateur ajoute un outil', async () => {
    const calls = mockApi({
      ...catalog(ADMIN),
      'POST /tools': () => ({ status: 201, body: TOOLS[1] }),
    });
    const user = userEvent.setup();
    renderApp('/outils/gestion');
    await user.click(await screen.findByRole('button', { name: 'Ajouter un outil' }));
    await user.type(screen.getByLabelText('Nom'), 'Notepad++');
    await user.type(screen.getByLabelText('Pictogramme (2 à 4 caractères)'), 'N++');
    await user.type(screen.getByLabelText('Description'), 'Éditeur de texte.');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Outil enregistré.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST' && c.path === '/tools')!.body).toMatchObject({
      name: 'Notepad++',
      abbreviation: 'N++',
      categoryId: 'c-office',
      platforms: ['Windows'],
      featured: false,
    });
  });

  it('l’administrateur retire un outil du catalogue', async () => {
    const calls = mockApi({
      ...catalog(ADMIN),
      'PATCH /tools/zip': () => ({ body: { ...TOOLS[1], active: false } }),
    });
    const user = userEvent.setup();
    renderApp('/outils/gestion');
    const row = await screen.findByRole('article', { name: '7-Zip' });
    await user.click(within(row).getByRole('button', { name: 'Retirer du catalogue' }));
    await vi.waitFor(() =>
      expect(calls.find((c) => c.method === 'PATCH' && c.path === '/tools/zip')!.body).toEqual({
        active: false,
      }),
    );
  });
});
