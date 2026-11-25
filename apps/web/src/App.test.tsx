import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { AuthProvider } from './core/auth/AuthContext';
import { setCsrfToken, setUnauthorizedHandler } from './core/api/client';
import {
  ADMIN_MENU,
  ADMIN_PROFILE,
  EMPTY_NOTIFICATIONS,
  HOME_DATA,
  VISITOR_HOME,
  VISITOR_MENU,
} from './test/fixtures';
import { mockApi, type MockHandler } from './test/mockApi';

const ok =
  (body: unknown): MockHandler =>
  () => ({ body });
const unauthorized: MockHandler = () => ({ status: 401, body: { message: 'Connexion requise.' } });

function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(undefined);
  setUnauthorizedHandler(undefined);
});

const visitor = {
  'GET /auth/me': unauthorized,
  'GET /menu': ok({ items: VISITOR_MENU }),
  'GET /home': ok(VISITOR_HOME),
};

describe('lecture libre sans connexion (AD-11)', () => {
  it('un visiteur parcourt l’intranet, avec un bouton « Se connecter » à la place de la cloche et du profil', async () => {
    const calls = mockApi(visitor);
    renderApp();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bienvenue sur l’intranet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Se connecter' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Notifications/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Administration' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Publier une actualité' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith('/notifications'))).toBe(false);
  });

  it('« Se connecter » ouvre la connexion, d’où l’on peut revenir sans se connecter', async () => {
    mockApi(visitor);
    const user = userEvent.setup();
    renderApp('/outils');
    await user.click(await screen.findByRole('link', { name: 'Se connecter' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Connexion' })).toBeInTheDocument();
    expect(screen.getByLabelText('Mot de passe')).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('link', { name: 'Continuer sans se connecter' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Outils informatiques' }),
    ).toBeInTheDocument();
  });
});

describe('connexion', () => {
  beforeEach(() => {
    mockApi({ 'GET /auth/me': unauthorized });
  });

  it('demande les deux champs avant d’appeler le serveur', async () => {
    const user = userEvent.setup();
    renderApp('/connexion');
    await user.click(await screen.findByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Renseignez votre identifiant et votre mot de passe.',
    );
  });
});

describe('connexion — réponses du serveur', () => {
  it('affiche l’erreur du serveur dans une zone annoncée et vide le mot de passe', async () => {
    mockApi({
      'GET /auth/me': unauthorized,
      'POST /auth/login': () => ({
        status: 401,
        body: {
          message: 'Identifiant ou mot de passe incorrect, ou compte temporairement bloqué.',
        },
      }),
    });
    const user = userEvent.setup();
    renderApp('/connexion');
    await user.type(await screen.findByLabelText('Matricule ou courriel'), 'A-001');
    await user.type(screen.getByLabelText('Mot de passe'), 'mauvais');
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Identifiant ou mot de passe incorrect',
    );
    expect(screen.getByLabelText('Mot de passe')).toHaveValue('');
  });

  it('ouvre l’intranet avec le menu de l’API et le profil de l’utilisateur', async () => {
    const calls = mockApi({
      'GET /auth/me': unauthorized,
      'POST /auth/login': ok(ADMIN_PROFILE),
      'GET /menu': ok({ items: ADMIN_MENU }),
      'GET /home': ok(HOME_DATA),
      'GET /notifications': ok(EMPTY_NOTIFICATIONS),
    });
    const user = userEvent.setup();
    renderApp('/connexion');
    await user.type(await screen.findByLabelText('Matricule ou courriel'), ' A-001 ');
    await user.type(screen.getByLabelText('Mot de passe'), 'Un-bon-mot-de-passe-12');
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bonjour, Awa' }),
    ).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/auth/login')!.body).toEqual({
      identifier: 'A-001',
      password: 'Un-bon-mot-de-passe-12',
    });
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual([
      'Accueil',
      'Actualités et annonces',
      'Partage de données',
      'Outils informatiques',
      'Applications DSSI',
      'Administration',
    ]);
    expect(screen.getByRole('button', { name: /Awa Diop/ })).toHaveTextContent(
      'Administrateur · DSSI',
    );
  });
});

describe('session ouverte', () => {
  const signedIn = (extra: Record<string, MockHandler> = {}) =>
    mockApi({
      'GET /auth/me': ok(ADMIN_PROFILE),
      'GET /menu': ok({ items: ADMIN_MENU }),
      'GET /home': ok(HOME_DATA),
      'GET /notifications': ok(EMPTY_NOTIFICATIONS),
      ...extra,
    });

  it('rouvre directement la page demandée', async () => {
    signedIn();
    renderApp('/outils');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Outils informatiques' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Outils informatiques' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('affiche « page introuvable » pour une route inconnue ou un module désactivé', async () => {
    signedIn();
    const { unmount } = renderApp('/nimporte-quoi');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page introuvable' }),
    ).toBeInTheDocument();
    unmount();
    renderApp('/assistant');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page introuvable' }),
    ).toBeInTheDocument();
  });

  it('se déconnecte depuis le menu de l’utilisateur, avec le jeton CSRF, et redevient visiteur', async () => {
    let out = false;
    const calls = signedIn({
      'POST /auth/logout': () => {
        out = true;
        return { status: 204 };
      },
      'GET /menu': () => ({ body: { items: out ? VISITOR_MENU : ADMIN_MENU } }),
      'GET /home': () => ({ body: out ? VISITOR_HOME : HOME_DATA }),
    });
    const user = userEvent.setup();
    renderApp('/outils');
    await user.click(await screen.findByRole('button', { name: /Awa Diop/ }));
    await user.click(screen.getByRole('button', { name: 'Se déconnecter' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bienvenue sur l’intranet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Se connecter' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Administration' })).not.toBeInTheDocument();
    expect(calls.find((c) => c.path === '/auth/logout')!.headers.get('X-CSRF-Token')).toBe(
      'csrf-test-token',
    );
  });

  it('le menu de l’utilisateur se ferme avec Échap et rend le focus au bouton', async () => {
    signedIn();
    const user = userEvent.setup();
    renderApp();
    const trigger = await screen.findByRole('button', { name: /Awa Diop/ });
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });

  it('ramène à la connexion avec un message quand la session a expiré', async () => {
    mockApi({ 'GET /auth/me': ok(ADMIN_PROFILE), 'GET /menu': unauthorized });
    renderApp();
    expect(await screen.findByRole('heading', { level: 1, name: 'Connexion' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Votre session a expiré');
  });

  it('propose de réessayer quand le menu ne se charge pas', async () => {
    let attempts = 0;
    mockApi({
      'GET /auth/me': ok(ADMIN_PROFILE),
      'GET /menu': () =>
        ++attempts === 1 ? { status: 500, body: {} } : { body: { items: ADMIN_MENU } },
      'GET /home': ok(HOME_DATA),
      'GET /notifications': ok(EMPTY_NOTIFICATIONS),
    });
    const user = userEvent.setup();
    renderApp();
    expect(await screen.findByRole('alert')).toHaveTextContent('Le menu n’a pas pu être chargé.');
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bonjour, Awa' }),
    ).toBeInTheDocument();
  });
});

describe('mot de passe provisoire (EF-02)', () => {
  const provisional = { ...ADMIN_PROFILE, mustChangePassword: true };

  it('impose le changement avant tout le reste, sans afficher la navigation', async () => {
    mockApi({ 'GET /auth/me': ok(provisional) });
    renderApp('/outils');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Changer le mot de passe' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Votre mot de passe est provisoire/)).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('vérifie la longueur et la confirmation avant d’appeler le serveur', async () => {
    mockApi({ 'GET /auth/me': ok(provisional) });
    const user = userEvent.setup();
    renderApp();
    await user.type(await screen.findByLabelText('Mot de passe actuel'), 'provisoire');
    await user.type(screen.getByLabelText('Nouveau mot de passe'), 'court');
    await user.click(screen.getByRole('button', { name: 'Enregistrer le mot de passe' }));
    expect(
      await screen.findByText('Le nouveau mot de passe doit comporter au moins 12 caractères.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Nouveau mot de passe')).toHaveAttribute('aria-invalid', 'true');

    await user.clear(screen.getByLabelText('Nouveau mot de passe'));
    await user.type(screen.getByLabelText('Nouveau mot de passe'), 'Nouveau-mot-de-passe-34');
    await user.type(
      screen.getByLabelText('Confirmer le nouveau mot de passe'),
      'Autre-chose-completement',
    );
    await user.click(screen.getByRole('button', { name: 'Enregistrer le mot de passe' }));
    expect(await screen.findByText(/ne correspondent pas/)).toBeInTheDocument();
  });

  it('enregistre le nouveau mot de passe puis ouvre l’accueil', async () => {
    let changed = false;
    const calls = mockApi({
      'GET /auth/me': () => ({ body: { ...ADMIN_PROFILE, mustChangePassword: !changed } }),
      'POST /auth/change-password': () => {
        changed = true;
        return { status: 204 };
      },
      'GET /menu': ok({ items: ADMIN_MENU }),
      'GET /home': ok(HOME_DATA),
      'GET /notifications': ok(EMPTY_NOTIFICATIONS),
    });
    const user = userEvent.setup();
    renderApp();
    await user.type(await screen.findByLabelText('Mot de passe actuel'), 'provisoire');
    await user.type(screen.getByLabelText('Nouveau mot de passe'), 'Nouveau-mot-de-passe-34');
    await user.type(
      screen.getByLabelText('Confirmer le nouveau mot de passe'),
      'Nouveau-mot-de-passe-34',
    );
    await user.click(screen.getByRole('button', { name: 'Enregistrer le mot de passe' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bonjour, Awa' }),
    ).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/auth/change-password')!.body).toEqual({
      currentPassword: 'provisoire',
      newPassword: 'Nouveau-mot-de-passe-34',
    });
  });

  it('affiche le message du serveur (mauvais mot de passe actuel)', async () => {
    mockApi({
      'GET /auth/me': ok(provisional),
      'POST /auth/change-password': () => ({
        status: 400,
        body: { message: 'Mot de passe actuel incorrect.' },
      }),
    });
    const user = userEvent.setup();
    renderApp();
    await user.type(await screen.findByLabelText('Mot de passe actuel'), 'faux');
    await user.type(screen.getByLabelText('Nouveau mot de passe'), 'Nouveau-mot-de-passe-34');
    await user.type(
      screen.getByLabelText('Confirmer le nouveau mot de passe'),
      'Nouveau-mot-de-passe-34',
    );
    await user.click(screen.getByRole('button', { name: 'Enregistrer le mot de passe' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Mot de passe actuel incorrect.'),
    );
  });
});
