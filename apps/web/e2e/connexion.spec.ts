import { expect, test } from '@playwright/test';
import { GOOD_PASSWORD, mockApi } from './fixtures';

test.describe('connexion (API simulée)', () => {
  test('un visiteur consulte sans connexion, se connecte depuis la barre, puis retrouve la page où il était', async ({
    page,
  }) => {
    await mockApi(page, { authenticated: false });
    await page.goto('/outils');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Outils informatiques');
    await page.getByRole('link', { name: 'Se connecter', exact: true }).click();
    await expect(page).toHaveURL(/\/connexion$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Connexion');

    await page.getByLabel('Matricule ou courriel').fill('A-001');
    await page.getByLabel('Mot de passe').fill(GOOD_PASSWORD);
    await page.getByRole('button', { name: 'Se connecter' }).click();

    await expect(page).toHaveURL(/\/outils$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Outils informatiques');
  });

  test('un mauvais mot de passe affiche l’erreur et vide le champ', async ({ page }) => {
    await mockApi(page, { authenticated: false });
    await page.goto('/connexion');
    await page.getByLabel('Matricule ou courriel').fill('A-001');
    await page.getByLabel('Mot de passe').fill('faux');
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page.getByRole('alert')).toContainText('Identifiant ou mot de passe incorrect');
    await expect(page.getByLabel('Mot de passe')).toHaveValue('');
  });

  test('un compte provisoire doit changer son mot de passe avant d’entrer', async ({ page }) => {
    await mockApi(page, { mustChangePassword: true });
    await page.goto('/documents');
    await expect(page).toHaveURL(/\/mot-de-passe$/);
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await page.getByLabel('Mot de passe actuel').fill('provisoire');
    await page.getByLabel('Nouveau mot de passe', { exact: true }).fill('Nouveau-mot-de-passe-34');
    await page.getByLabel('Confirmer le nouveau mot de passe').fill('Nouveau-mot-de-passe-34');
    await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bonjour, Awa');
  });

  test('la déconnexion ramène à l’accueil, en visiteur', async ({ page }) => {
    await mockApi(page);
    await page.goto('/outils');
    await page.getByRole('button', { name: /Awa Diop/ }).click();
    await page.getByRole('button', { name: 'Se déconnecter' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bienvenue sur l’intranet');
    await expect(page.getByRole('link', { name: 'Se connecter', exact: true })).toBeVisible();
  });

  test('tout se fait au clavier : lien d’évitement en premier, formulaire rempli et envoyé sans souris', async ({
    page,
  }) => {
    await mockApi(page, { authenticated: false });
    await page.goto('/connexion');
    // Le focus est déjà dans le premier champ ; le lien d’évitement est juste avant lui dans l’ordre de tabulation.
    await expect(page.getByLabel('Matricule ou courriel')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('link', { name: 'Aller au contenu' })).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.type('A-001');
    await page.keyboard.press('Tab');
    await page.keyboard.type(GOOD_PASSWORD);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bonjour, Awa');
  });
});
