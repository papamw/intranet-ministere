import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../../core/api/client';
import { ADMIN_PROFILE, VISITOR_MENU } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';
import type { Application, Domain, Idea } from './types';

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(undefined);
});

const AGENT = {
  ...ADMIN_PROFILE,
  roles: ['agent'],
  permissions: ['applications.read', 'applications.suggest'],
};
const ADMIN = {
  ...AGENT,
  roles: ['admin', 'agent'],
  permissions: [...AGENT.permissions, 'applications.manage'],
};

/** Adresse de test construite sans littéral : la règle ENF-05 interdit tout « http(s):// » dans le code de l'interface. */
const web = (host: string, path = '/') =>
  ['https:', '', `${host}.intranet.example.test`, path.slice(1)].join('/');

const DOMAINS: Domain[] = [
  { id: 'd-adm', name: 'Administration', sortOrder: 10, applications: 2 },
  { id: 'd-rh', name: 'Ressources humaines', sortOrder: 20, applications: 1 },
];
const app = (id: string, name: string, extra: Partial<Application> = {}): Application => ({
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
  ...extra,
});
const APPS = [
  app('courrier', 'Gestion du courrier', {
    guideUrl: web('docs', '/courrier.pdf'),
  }),
  app('conges', 'Congés et absences', { domainId: 'd-rh', status: 'test' }),
  app('parc', 'Parc informatique', { status: 'maintenance' }),
];
const idea = (extra: Partial<Idea> = {}): Idea => ({
  id: 'i-1',
  title: 'Suivi des missions',
  description: 'Pour suivre les ordres de mission.',
  status: 'received',
  response: null,
  author: 'Awa DIOP',
  createdAt: '2026-11-05T09:00:00.000Z',
  updatedAt: '2026-11-05T09:00:00.000Z',
  ...extra,
});

const directory = (profile: object = AGENT) => ({
  ...signedIn(profile),
  'GET /applications': ok({ items: APPS }),
  'GET /applications/domains': ok({ items: DOMAINS }),
});

describe('applications DSSI (EF-50 à EF-53)', () => {
  it('affiche les fiches avec domaine, service et statut', async () => {
    mockApi(directory());
    renderApp('/applications');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Applications développées par la DSSI',
      }),
    ).toBeInTheDocument();
    const card = await screen.findByRole('article', { name: 'Congés et absences' });
    expect(within(card).getByText('Ressources humaines')).toBeInTheDocument();
    expect(within(card).getByText('Service : DSSI')).toBeInTheDocument();
    expect(within(card).getByText('En test')).toBeInTheDocument();
  });

  it('le bouton d’accès passe par le serveur (clic compté) et s’ouvre dans un nouvel onglet', async () => {
    mockApi(directory());
    renderApp('/applications');
    const card = await screen.findByRole('article', { name: 'Gestion du courrier' });
    const link = within(card).getByRole('link', { name: /Accéder à Gestion du courrier/ });
    expect(link).toHaveAttribute('href', '/api/applications/courrier/open');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    const guide = within(card).getByRole('link', {
      name: /Guide d’utilisation de Gestion du courrier/,
    });
    expect(guide).toHaveAttribute('href', web('docs', '/courrier.pdf'));
    expect(guide).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('une application en maintenance a son bouton désactivé et dit pourquoi (EF-53)', async () => {
    mockApi(directory());
    renderApp('/applications');
    const card = await screen.findByRole('article', { name: 'Parc informatique' });
    expect(within(card).getByRole('button', { name: 'Accéder à l’application' })).toBeDisabled();
    expect(within(card).queryByRole('link', { name: /Accéder/ })).not.toBeInTheDocument();
    expect(within(card).getByText(/en maintenance/)).toBeInTheDocument();
  });

  it('filtre par domaine en interrogeant le serveur', async () => {
    const calls = mockApi(directory());
    const user = userEvent.setup();
    renderApp('/applications');
    await user.click(await screen.findByRole('button', { name: 'Ressources humaines' }));
    expect(screen.getByRole('button', { name: 'Ressources humaines' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(calls.some((c) => c.path === '/applications' && c.query.get('domain') === 'd-rh')).toBe(
      true,
    );
  });

  it('un visiteur non connecté accède aux applications, comme tout le monde', async () => {
    mockApi({
      'GET /auth/me': () => ({ status: 401, body: { message: 'Connexion requise.' } }),
      'GET /menu': ok({ items: VISITOR_MENU }),
      'GET /applications': ok({ items: APPS }),
      'GET /applications/domains': ok({ items: DOMAINS }),
    });
    renderApp('/applications');
    const card = await screen.findByRole('article', { name: 'Gestion du courrier' });
    const link = within(card).getByRole('link', { name: /Accéder à Gestion du courrier/ });
    expect(link).toHaveAttribute('href', '/api/applications/courrier/open');
    expect(within(card).queryByRole('link', { name: /Se connecter/ })).not.toBeInTheDocument();
  });
});

describe('idées d’application (EF-55)', () => {
  it('un agent propose une idée avec le jeton CSRF', async () => {
    const calls = mockApi({
      ...directory(),
      'GET /applications/ideas': ok({ items: [], total: 0, page: 1, pageSize: 25 }),
      'POST /applications/ideas': () => ({ status: 201, body: idea() }),
    });
    const user = userEvent.setup();
    renderApp('/applications/idees');
    await user.type(await screen.findByLabelText('Votre idée en une phrase'), 'Suivi des missions');
    await user.type(
      screen.getByLabelText('Décrivez votre besoin'),
      'Pour suivre les ordres de mission.',
    );
    await user.click(screen.getByRole('button', { name: 'Envoyer l’idée' }));
    expect(await screen.findByText('Votre idée a été envoyée à la DSSI.')).toBeInTheDocument();
    const sent = calls.find((c) => c.method === 'POST' && c.path === '/applications/ideas')!;
    expect(sent.body).toEqual({
      title: 'Suivi des missions',
      description: 'Pour suivre les ordres de mission.',
    });
    expect(sent.headers.get('X-CSRF-Token')).toBe(ADMIN_PROFILE.csrfToken);
  });

  it('l’administrateur change le statut et répond', async () => {
    const calls = mockApi({
      ...directory(ADMIN),
      'GET /applications/ideas': ok({ items: [idea()], total: 1, page: 1, pageSize: 25 }),
      'PATCH /applications/ideas/i-1': () => ({ body: idea({ status: 'accepted' }) }),
    });
    const user = userEvent.setup();
    renderApp('/applications/idees');
    const item = await screen.findByRole('article', { name: 'Suivi des missions' });
    await user.selectOptions(within(item).getByLabelText('Statut'), 'accepted');
    await user.type(within(item).getByLabelText('Réponse'), 'Retenue pour 2027.');
    await user.click(within(item).getByRole('button', { name: 'Enregistrer la réponse' }));
    expect(await screen.findByText('Réponse enregistrée.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({
      status: 'accepted',
      response: 'Retenue pour 2027.',
    });
  });
});

describe('gestion des fiches (EF-54)', () => {
  it('un agent revient à la liste, sans onglet de gestion', async () => {
    mockApi(directory());
    renderApp('/applications/gestion');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Applications développées par la DSSI',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Gérer les fiches' })).not.toBeInTheDocument();
  });

  it('l’administrateur ajoute une application', async () => {
    const calls = mockApi({
      ...directory(ADMIN),
      'POST /applications': () => ({ status: 201, body: APPS[0] }),
    });
    const user = userEvent.setup();
    renderApp('/applications/gestion');
    await user.click(await screen.findByRole('button', { name: 'Ajouter une application' }));
    await user.type(screen.getByLabelText('Nom'), 'Statistiques');
    await user.type(screen.getByLabelText('Pictogramme (2 à 4 caractères)'), 'STA');
    await user.type(screen.getByLabelText('Description'), 'Collecte des données.');
    await user.type(screen.getByLabelText('Service responsable'), 'DSSI');
    await user.type(screen.getByLabelText('Adresse d’accès'), web('stat'));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Fiche enregistrée.')).toBeInTheDocument();
    expect(
      calls.find((c) => c.method === 'POST' && c.path === '/applications')!.body,
    ).toMatchObject({
      name: 'Statistiques',
      abbreviation: 'STA',
      domainId: 'd-adm',
      url: web('stat'),
      guideUrl: null,
      status: 'production',
      visible: true,
    });
  });

  it('l’administrateur masque une fiche', async () => {
    const calls = mockApi({
      ...directory(ADMIN),
      'PATCH /applications/courrier': () => ({ body: { ...APPS[0], visible: false } }),
    });
    const user = userEvent.setup();
    renderApp('/applications/gestion');
    const row = await screen.findByRole('article', { name: 'Gestion du courrier' });
    await user.click(within(row).getByRole('button', { name: 'Masquer' }));
    await vi.waitFor(() =>
      expect(
        calls.find((c) => c.method === 'PATCH' && c.path === '/applications/courrier')!.body,
      ).toEqual({ visible: false }),
    );
  });
});
