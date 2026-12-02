import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../App';
import { AuthProvider } from '../core/auth/AuthContext';
import { ADMIN_MENU, ADMIN_PROFILE, EMPTY_NOTIFICATIONS, HOME_DATA } from './fixtures';
import type { MockHandler } from './mockApi';

export const ok =
  (body: unknown): MockHandler =>
  () => ({ body });

/** Routes communes d'une session ouverte : profil, menu, accueil, cloche. */
export const signedIn = (profile: object = ADMIN_PROFILE): Record<string, MockHandler> => ({
  'GET /auth/me': ok(profile),
  'GET /menu': ok({ items: ADMIN_MENU }),
  'GET /home': ok(HOME_DATA),
  'GET /notifications': ok(EMPTY_NOTIFICATIONS),
});

/** Affiche l'application complète à une adresse donnée (routeur en mémoire, session via l'API simulée). */
export function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}
