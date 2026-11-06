import { expect, test, type Page } from '@playwright/test';

/**
 * Parcours réel : interface + API + PostgreSQL. Variables : FULLSTACK_URL, FULLSTACK_ID (matricule de
 * l'administrateur créé par `create-admin`) et FULLSTACK_PROVISIONAL_PASSWORD. Le test change ce mot de passe :
 * à n'exécuter que sur une pile jetable (scripts/fullstack-e2e.sh).
 */
const id = process.env.FULLSTACK_ID;
const provisional = process.env.FULLSTACK_PROVISIONAL_PASSWORD;
const FINAL = 'Mot-de-passe-definitif-2026';

test.skip(!id || !provisional, 'FULLSTACK_ID et FULLSTACK_PROVISIONAL_PASSWORD requis');
test.describe.configure({ mode: 'serial' });

async function signIn(page: Page, password: string) {
  await page.getByLabel('Matricule ou courriel').fill(id!);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

test('un visiteur est renvoyé à la connexion ; un mauvais mot de passe est refusé', async ({
  page,
}) => {
  await page.goto('/outils');
  await expect(page).toHaveURL(/\/connexion$/);
  await signIn(page, 'mauvais-mot-de-passe-1');
  await expect(page.getByRole('alert')).toContainText('Identifiant ou mot de passe incorrect');
  expect((await page.request.get('/api/menu')).status()).toBe(401);
});

test('le mot de passe provisoire doit être changé avant d’accéder à l’intranet', async ({
  page,
}) => {
  await page.goto('/');
  await signIn(page, provisional!);
  await expect(page).toHaveURL(/\/mot-de-passe$/);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  // Le serveur applique la règle, pas seulement l'interface (ES-03).
  expect((await page.request.get('/api/menu')).status()).toBe(200);
  expect((await page.request.get('/api/admin/modules')).status()).toBe(403);

  await page.getByLabel('Mot de passe actuel').fill(provisional!);
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(FINAL);
  await page.getByLabel('Confirmer le nouveau mot de passe').fill(FINAL);
  await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accueil');
});

test('le menu vient de l’API : 6 onglets en bas, 5 emplacements « bientôt disponible » en haut', async ({
  page,
}) => {
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accueil');

  const bottom = page.getByTestId('row-bottom').getByRole('link');
  await expect(bottom).toHaveText([
    'Accueil',
    'Actualités et annonces',
    'Partage de données',
    'Outils informatiques',
    'Applications DSSI',
    'Administration',
  ]);
  const top = page.getByTestId('row-top').locator('[aria-disabled="true"]');
  await expect(top).toHaveCount(5);
  await expect(page.getByRole('button', { name: /Administrateur · DSSI/ })).toBeVisible();

  await page.getByRole('link', { name: 'Outils informatiques' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Outils informatiques');
});

test('désactiver un module le retire du menu sans redémarrage, et le réactiver le ramène', async ({
  page,
}) => {
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('link', { name: 'Outils informatiques' })).toBeVisible();

  const profile = await (await page.request.get('/api/auth/me')).json();
  const patch = (enabled: boolean) =>
    page.request.patch('/api/admin/modules/tools', {
      data: { enabled },
      headers: { 'X-CSRF-Token': profile.csrfToken },
    });

  expect((await patch(false)).status()).toBe(200);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Outils informatiques' })).toHaveCount(0);
  await page.goto('/outils');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page introuvable');

  expect((await patch(true)).status()).toBe(200);
  await page.goto('/outils');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Outils informatiques');
});

test('la déconnexion ferme la session côté serveur', async ({ page }) => {
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await page.getByRole('button', { name: /Administrateur · DSSI/ }).click();
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion$/);
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
  expect((await page.request.get('/api/menu')).status()).toBe(401);
});
