import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures';

test.beforeEach(async ({ page }) => {
  await mockApi(page);
});

test.describe('Administration (API simulée)', () => {
  test('Administration → modules : la page reprend la maquette', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Administration des modules');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Architecture de la plateforme' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Modules installés' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Rôles et accès' })).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Administration' })
        .getByRole('link', { name: 'Modules' }),
    ).toHaveAttribute('aria-current', 'page');
  });

  test('désactiver un module retire son onglet tout de suite, sans recharger la page ; le réactiver le ramène', async ({
    page,
  }) => {
    await page.goto('/admin');
    const tab = page
      .getByRole('navigation', { name: 'Navigation principale' })
      .getByRole('link', { name: 'Outils informatiques' });
    const mobile = (page.viewportSize()?.width ?? 0) <= 1280;
    if (!mobile) await expect(tab).toBeVisible();

    const card = page
      .getByRole('heading', { level: 3, name: 'Outils informatiques' })
      .locator('xpath=ancestor::article');
    await card.getByRole('checkbox', { name: 'Activé' }).click();
    await expect(page.getByText('Module « Outils informatiques » désactivé.')).toBeVisible();
    await expect(card.getByRole('checkbox', { name: 'Activé' })).not.toBeChecked();
    if (!mobile) await expect(tab).toHaveCount(0);
    expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(1); // aucune navigation complète

    await card.getByRole('checkbox', { name: 'Activé' }).click();
    await expect(page.getByText('Module « Outils informatiques » activé.')).toBeVisible();
    await expect(card.getByRole('checkbox', { name: 'Activé' })).toBeChecked();
    if (!mobile) await expect(tab).toBeVisible();
  });

  test('les modules du noyau sont verrouillés', async ({ page }) => {
    await page.goto('/admin');
    const card = page
      .getByRole('heading', { level: 3, name: 'Accueil' })
      .locator('xpath=ancestor::article');
    await expect(card.getByRole('checkbox', { name: 'Activé' })).toBeDisabled();
  });

  test('utilisateurs : liste, création et mot de passe provisoire affiché une fois', async ({
    page,
  }) => {
    await page.goto('/admin/utilisateurs');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Utilisateurs');
    await expect(
      page.getByRole('table', { name: 'Liste des utilisateurs' }).getByRole('row'),
    ).toHaveCount(3);
    await expect(page.getByText('Mot de passe provisoire').first()).toBeVisible();

    await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
    await page.getByLabel('Matricule', { exact: true }).fill('M-777');
    await page.getByLabel('Prénom').fill('Awa');
    await page.getByLabel('Nom', { exact: true }).fill('Diop');
    await page.getByLabel('Courriel', { exact: true }).fill('awa@example.test');
    await page.getByRole('button', { name: 'Créer le compte' }).click();
    await expect(page.getByText('Provisoire-e2e-2026')).toBeVisible();
    await page.getByRole('button', { name: 'Fermer' }).click();
    await expect(page.getByText('Provisoire-e2e-2026')).toHaveCount(0);
  });

  test('rôles et journal d’audit s’affichent', async ({ page }) => {
    await page.goto('/admin/roles');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rôles et accès');
    await expect(page.getByRole('region', { name: 'Administrateur' })).toBeVisible();
    await page.goto('/admin/journal');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Journal d’audit');
    await expect(
      page.getByRole('table', { name: 'Entrées du journal d’audit' }).getByText('Utilisateur créé'),
    ).toBeVisible();
  });

  test('sur téléphone, les tableaux défilent dans leur cadre et la page ne défile pas horizontalement', async ({
    page,
  }) => {
    test.skip((page.viewportSize()?.width ?? 0) > 500, 'téléphone seulement');
    for (const path of ['/admin', '/admin/utilisateurs', '/admin/roles', '/admin/journal']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });

  test('une route d’administration inconnue revient aux modules', async ({ page }) => {
    await page.goto('/admin/nimporte-quoi');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Administration des modules');
  });
});
