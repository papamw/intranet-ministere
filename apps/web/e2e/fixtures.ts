import type { Page } from '@playwright/test';
import { ADMIN_MENU, ADMIN_PROFILE } from '../src/test/fixtures';

export const GOOD_PASSWORD = 'Un-bon-mot-de-passe-12';

/**
 * Simule l'API pour tester l'interface seule (le parcours avec la vraie API est dans fullstack.spec.ts).
 * `authenticated: false` démarre sur l'écran de connexion ; `mustChangePassword` simule un compte provisoire.
 */
export async function mockApi(
  page: Page,
  opts: { authenticated?: boolean; mustChangePassword?: boolean } = {},
) {
  const state = {
    authenticated: opts.authenticated ?? true,
    mustChangePassword: opts.mustChangePassword ?? false,
  };
  const profile = () => ({ ...ADMIN_PROFILE, mustChangePassword: state.mustChangePassword });
  const json = (status: number, body: unknown) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });

  await page.route('**/api/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    const key = `${route.request().method()} ${pathname.replace(/^\/api/, '')}`;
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
        return state.authenticated
          ? route.fulfill(json(200, { items: ADMIN_MENU }))
          : route.fulfill(json(401, { message: 'Connexion requise.' }));
      default:
        return route.fulfill(json(404, { message: `Route non simulée : ${key}` }));
    }
  });
  return state;
}
