import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures';

const ROUTES = [
  '/',
  '/actualites',
  '/documents',
  '/documents/espaces/s-dr',
  '/documents/fichiers/f-1',
  '/documents/mes-fichiers',
  '/documents/corbeille',
  '/outils',
  '/outils/demandes',
  '/outils/gestion',
  '/applications',
  '/applications/idees',
  '/applications/gestion',
  '/admin',
  '/admin/utilisateurs/import',
  '/admin/parametres',
  '/admin/architecture',
  '/recherche?q=budget',
  '/annuaire',
  '/salles',
  '/salles/reserver',
  '/salles/mes-reservations',
  '/salles/gestion',
  '/formations',
  '/formations/c1',
  '/formations/nouvelle',
  '/formations/sessions/s1/inscrits',
  '/support',
  '/support/nouvelle',
  '/support/toutes',
  '/support/t1',
  '/statistiques',
  '/statistiques/s1',
  '/statistiques/nouvelle',
  '/statistiques/brouillons',
  '/statistiques/responsables',
  '/statistiques/s1/modifier',
  '/documentation',
  '/documentation/nouveau',
  '/documentation/brouillons',
  '/documentation/d1',
  '/documentation/d1/modifier',
];

for (const route of ROUTES) {
  test(`@a11y axe-core sans erreur : ${route}`, async ({ page }) => {
    await mockApi(page);
    await page.goto(route);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  });
}

test('@a11y axe-core sans erreur : menu mobile ouvert', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 0) > 1280, 'menu burger seulement');
  await mockApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu' }).click();
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test('@a11y axe-core sans erreur : page de connexion', async ({ page }) => {
  await mockApi(page, { authenticated: false });
  await page.goto('/connexion');
  await expect(page.getByRole('heading', { level: 1, name: 'Connexion' })).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test('@a11y axe-core sans erreur : connexion avec erreur affichée', async ({ page }) => {
  await mockApi(page, { authenticated: false });
  await page.goto('/connexion');
  await page.getByLabel('Matricule ou courriel').fill('A-001');
  await page.getByLabel('Mot de passe').fill('mauvais-mot-de-passe');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toContainText('Identifiant ou mot de passe incorrect');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test('@a11y axe-core sans erreur : changement de mot de passe', async ({ page }) => {
  await mockApi(page, { mustChangePassword: true });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Changer le mot de passe' }),
  ).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test('@a11y axe-core sans erreur : menu de l’utilisateur ouvert', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Awa Diop/ }).click();
  await expect(page.getByRole('button', { name: 'Se déconnecter' })).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

for (const [name, path] of [
  ['modules', '/admin'],
  ['utilisateurs', '/admin/utilisateurs'],
  ['rôles', '/admin/roles'],
  ['journal', '/admin/journal'],
  ['fichiers', '/admin/fichiers'],
] as const) {
  test(`@a11y axe-core sans erreur : administration, ${name}`, async ({ page }) => {
    await mockApi(page);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Chargement…')).toHaveCount(0);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  });
}

test('@a11y axe-core sans erreur : formulaire utilisateur et configuration de module ouverts', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/admin/utilisateurs');
  await page.getByRole('button', { name: 'Modifier Awa Diop' }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: /Modifier l’utilisateur/ }),
  ).toBeVisible();
  let results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);

  await page.goto('/admin');
  await page.getByRole('button', { name: 'Configurer Outils informatiques' }).click();
  await expect(page.getByRole('group', { name: /Rôles destinataires/ })).toBeVisible();
  results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

for (const [name, path] of [
  ['accueil', '/'],
  ['liste', '/actualites'],
  ['lecture', '/actualites/p-1'],
  ['lecture d’une soumission (actions éditeur)', '/actualites/s-1'],
  ['mes publications', '/actualites/mes-publications'],
  ['à valider', '/actualites/a-valider'],
  ['agenda', '/actualites/agenda'],
  ['catégories', '/actualites/categories'],
] as const) {
  test(`@a11y axe-core sans erreur : actualités, ${name}`, async ({ page }) => {
    await mockApi(page);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Chargement…')).toHaveCount(0);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  });
}

test('@a11y axe-core sans erreur : éditeur de texte riche, formulaire et panneaux', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/actualites/nouvelle');
  await expect(page.getByRole('textbox', { name: 'Texte de la publication' })).toBeVisible();
  let results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);

  await page.getByRole('button', { name: 'Enregistrer le brouillon' }).click(); // erreurs de validation affichées
  await expect(page.getByText('Champ requis').first()).toBeVisible();
  results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);

  await page.goto('/actualites/s-1');
  await page.getByRole('button', { name: 'Refuser' }).click();
  await expect(page.getByRole('form', { name: 'Refuser' })).toBeVisible();
  results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test('@a11y axe-core sans erreur : cloche de notifications ouverte', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Notifications/ }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Notifications' })).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test('@a11y axe-core sans erreur : dépôt avec liste nommée ouverte', async ({ page }) => {
  await mockApi(page);
  await page.goto('/documents/espaces/s-dr');
  const drop = page.locator('#deposer');
  await drop.getByLabel('Fichiers à déposer').setInputFiles({
    name: 'Note.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4'),
  });
  await drop.getByRole('radio', { name: /Restreint/ }).check();
  await drop.getByLabel('Rechercher un agent').fill('fat');
  await expect(drop.getByRole('button', { name: 'Ajouter Fatou Ndiaye' })).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test('@a11y axe-core sans erreur : Partage de données sans connexion', async ({ page }) => {
  await mockApi(page, { authenticated: false });
  await page.goto('/documents/espaces/s-dr');
  await expect(page.getByRole('link', { name: 'Se connecter' })).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test('@a11y la recherche se lance depuis la barre du haut, au clavier', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await page.getByRole('searchbox', { name: 'Recherche' }).fill('budget');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/recherche\?q=budget$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Résultats pour « budget »');
  await expect(page.getByRole('link', { name: 'Budget 2027 de la direction' })).toBeVisible();
});

async function expectNoViolations(page: import('@playwright/test').Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
}

test('@a11y axe-core sans erreur : outils, formulaire d’ajout et panneau des versions ouverts', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/outils/gestion');
  await page.getByRole('button', { name: 'Ajouter un outil' }).click();
  await expect(page.getByLabel('Nom', { exact: true })).toBeVisible();
  await expectNoViolations(page);
  await page.getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('button', { name: 'Versions', exact: true }).first().click();
  await expectNoViolations(page);
});

test('@a11y axe-core sans erreur : applications, formulaire d’ajout ouvert', async ({ page }) => {
  await mockApi(page);
  await page.goto('/applications/gestion');
  await page.getByRole('button', { name: 'Ajouter une application' }).click();
  await expect(page.getByLabel('Nom', { exact: true })).toBeVisible();
  await expectNoViolations(page);
});

test('@a11y axe-core sans erreur : import CSV avec fichier en erreur', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/admin/users/import/preview', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        valid: false,
        count: 0,
        rows: [],
        errors: [{ line: 2, message: 'Courriel invalide.' }],
      }),
    }),
  );
  await page.goto('/admin/utilisateurs/import');
  await page.getByLabel('Fichier CSV').setInputFiles({
    name: 'agents.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('matricule;prenom;nom;courriel\r\nX;Y;Z;pas-un-courriel\r\n'),
  });
  await page.getByRole('button', { name: 'Vérifier le fichier' }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await expectNoViolations(page);
});

test('@a11y axe-core sans erreur : page en erreur serveur (500)', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/news**', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Erreur interne.' }),
    }),
  );
  await page.goto('/actualites');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectNoViolations(page);
});
