import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures';

const ROUTES = ['/', '/actualites', '/documents', '/outils', '/applications', '/admin'];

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
