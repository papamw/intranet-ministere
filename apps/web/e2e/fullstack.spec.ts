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

test('administration : désactiver un module depuis l’interface retire son onglet sans recharger', async ({
  page,
}) => {
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await page.getByRole('link', { name: 'Administration' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Administration des modules');

  const tab = page.getByTestId('row-bottom').getByRole('link', { name: 'Applications DSSI' });
  await expect(tab).toBeVisible();
  const card = page
    .getByRole('heading', { level: 3, name: 'Applications DSSI' })
    .locator('xpath=ancestor::article');
  await card.getByRole('checkbox', { name: 'Activé' }).click();
  await expect(page.getByText('Module « Applications DSSI » désactivé.')).toBeVisible();
  await expect(tab).toHaveCount(0);

  // Les modules du noyau ne peuvent pas être désactivés : le serveur le refuse aussi (409).
  const profile = await (await page.request.get('/api/auth/me')).json();
  const refused = await page.request.patch('/api/admin/modules/home', {
    data: { enabled: false },
    headers: { 'X-CSRF-Token': profile.csrfToken },
  });
  expect(refused.status()).toBe(409);

  await card.getByRole('checkbox', { name: 'Activé' }).click();
  await expect(tab).toBeVisible();
});

test('administration : créer un utilisateur depuis l’interface ; il doit changer son mot de passe provisoire', async ({
  page,
  browser,
}) => {
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accueil');
  await page.goto('/admin/utilisateurs');
  const matricule = `F-${Date.now()}`;
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  await page.getByLabel('Matricule', { exact: true }).fill(matricule);
  await page.getByLabel('Prénom').fill('Fatou');
  await page.getByLabel('Nom', { exact: true }).fill('Ndiaye');
  await page
    .getByLabel('Courriel', { exact: true })
    .fill(`${matricule.toLowerCase()}@example.test`);
  await page
    .getByLabel('Direction', { exact: true })
    .selectOption({ label: 'Direction des routes' });
  await page.getByRole('button', { name: 'Créer le compte' }).click();

  const secret = page
    .getByText('Mot de passe provisoire :')
    .locator('xpath=following-sibling::span[1]');
  await expect(secret).toBeVisible();
  const password = (await secret.textContent())!;
  expect(password).toMatch(/^[A-Za-z0-9_-]{20}$/);

  // Le nouvel agent se connecte avec ce mot de passe, dans un autre navigateur, et doit le changer.
  const other = await browser.newContext({
    baseURL: process.env.FULLSTACK_URL ?? 'http://localhost:8080',
  });
  const agent = await other.newPage();
  await agent.goto('/connexion');
  await agent.getByLabel('Matricule ou courriel').fill(matricule);
  await agent.getByLabel('Mot de passe').fill(password);
  await agent.getByRole('button', { name: 'Se connecter' }).click();
  await expect(agent).toHaveURL(/\/mot-de-passe$/);
  // Un agent n'a aucun accès à l'administration : refus côté serveur, pas seulement dans l'interface.
  expect((await agent.request.get('/api/admin/users')).status()).toBe(403);

  // Après avoir choisi son mot de passe, l'agent ne voit que les onglets de ses droits (critère d'acceptation de la phase 1).
  const personal = 'Agent-mot-de-passe-2026';
  await agent.getByLabel('Mot de passe actuel').fill(password);
  await agent.getByLabel('Nouveau mot de passe', { exact: true }).fill(personal);
  await agent.getByLabel('Confirmer le nouveau mot de passe').fill(personal);
  await agent.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await expect(agent.getByRole('heading', { level: 1 })).toHaveText('Accueil');
  await expect(agent.getByTestId('row-bottom').getByRole('link')).toHaveText([
    'Accueil',
    'Actualités et annonces',
    'Partage de données',
    'Outils informatiques',
    'Applications DSSI',
  ]);
  // « Réservation de salles » est réservée aux éditeurs et administrateurs : absente pour un agent.
  await expect(agent.getByTestId('row-top').locator('[aria-disabled="true"]')).toHaveCount(4);
  await expect(agent.getByTestId('row-top')).not.toContainText('Réservation de salles');
  await agent.goto('/admin');
  await expect(agent.getByRole('heading', { level: 1 })).toHaveText('Page introuvable');
  await other.close();

  await page.getByRole('button', { name: 'Fermer' }).click();
  await page.getByLabel('Rechercher (matricule, nom, courriel)').fill(matricule);
  await expect(
    page.getByRole('table', { name: 'Liste des utilisateurs' }).getByRole('row'),
  ).toHaveCount(2);
  // L'agent a changé son mot de passe : son état n'est plus « Mot de passe provisoire ».
  const row = page.getByRole('table', { name: 'Liste des utilisateurs' }).getByRole('row').nth(1);
  await expect(row).toContainText('Ndiaye');
  await expect(row).toContainText('Actif');
});

test('administration : le journal d’audit montre les actions, sans mot de passe', async ({
  page,
}) => {
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accueil');
  await page.goto('/admin/journal');
  const table = page.getByRole('table', { name: 'Entrées du journal d’audit' });
  await expect(table.getByText('Utilisateur créé').first()).toBeVisible();
  await expect(table.getByText('Module désactivé').first()).toBeVisible();
  expect(await page.content()).not.toContain(FINAL);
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
