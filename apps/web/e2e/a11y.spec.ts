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
