import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures';

const rowNames = (page: import('@playwright/test').Page) =>
  page.locator('tbody tr td:nth-child(2) a[href*="/documents/fichiers/"]').allTextContents();

test.describe('Partage de données (API simulée)', () => {
  test('ouvre l’espace de sa direction ; filtre par type et trie par colonne', async ({ page }) => {
    await mockApi(page);
    await page.goto('/documents');
    await expect(page).toHaveURL(/\/documents\/espaces\/s-dr$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Partage de données');
    await expect(page.getByRole('link', { name: 'Direction des routes' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('link', { name: 'Marchés 2026' })).toBeVisible();
    // Par défaut : les plus récents d'abord.
    await expect
      .poll(() => rowNames(page))
      .toEqual([
        'Procédure de demande d’accès VPN.pdf',
        'Tableau de suivi des projets.xlsx',
        'Présentation du comité de pilotage.pptx',
        'Export des données de suivi.csv',
      ]);

    await page.getByRole('button', { name: 'Tableurs' }).click();
    await expect(page.getByRole('button', { name: 'Tableurs' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect.poll(() => rowNames(page)).toEqual(['Tableau de suivi des projets.xlsx']);
    await expect(page).toHaveURL(/type=spreadsheet/);

    await page.getByRole('button', { name: 'Tous les fichiers' }).click();
    await page.getByRole('button', { name: 'Trier par Nom' }).click();
    await expect(page.locator('th[aria-sort="ascending"]')).toContainText('Nom');
    await expect
      .poll(() => rowNames(page))
      .toEqual([
        'Export des données de suivi.csv',
        'Présentation du comité de pilotage.pptx',
        'Procédure de demande d’accès VPN.pdf',
        'Tableau de suivi des projets.xlsx',
      ]);
    await page.getByRole('button', { name: 'Trier par Nom' }).click();
    await expect(page.locator('th[aria-sort="descending"]')).toContainText('Nom');
  });

  test('entre dans un dossier, avec le fil d’Ariane', async ({ page }) => {
    await mockApi(page);
    await page.goto('/documents/espaces/s-dr');
    await page.getByRole('link', { name: 'Marchés 2026' }).click();
    const crumbs = page.getByRole('navigation', { name: 'Fil d’Ariane' });
    await expect(crumbs.locator('[aria-current="page"]')).toHaveText('Marchés 2026');
    await expect.poll(() => rowNames(page)).toEqual(['Cahier des clauses.docx']);
    await crumbs.getByRole('link', { name: 'Direction des routes' }).click();
    await expect(page.getByRole('link', { name: 'Marchés 2026' })).toBeVisible();
  });

  test('dépose un fichier avec son niveau d’accès ; il attend l’analyse antivirus', async ({
    page,
  }) => {
    await mockApi(page);
    await page.goto('/documents/espaces/s-dr');
    const drop = page.locator('#deposer');
    await drop.getByLabel('Fichiers à déposer').setInputFiles({
      name: 'Compte rendu.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Compte rendu de réunion'),
    });
    await drop.getByRole('button', { name: 'Envoyer' }).click();
    await expect(drop.getByText('Choisissez un niveau d’accès.')).toBeVisible();

    await drop.getByRole('radio', { name: /Direction/ }).check();
    await drop.getByRole('button', { name: 'Envoyer' }).click();
    await expect(drop.getByText(/il sera disponible après l’analyse antivirus/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Compte rendu.txt' })).toBeVisible();
    await expect(page.getByText('Analyse antivirus en cours')).toBeVisible();

    await page.getByRole('link', { name: 'Mes fichiers' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mes fichiers');
    await expect(page.getByRole('link', { name: 'Compte rendu.txt' })).toBeVisible();
  });

  test('un dépôt du même nom demande confirmation et devient une nouvelle version', async ({
    page,
  }) => {
    await mockApi(page);
    await page.goto('/documents/espaces/s-dr');
    const drop = page.locator('#deposer');
    await drop.getByLabel('Fichiers à déposer').setInputFiles({
      name: 'Procédure de demande d’accès VPN.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 nouvelle version'),
    });
    await drop.getByRole('radio', { name: /Ministère/ }).check();
    await drop.getByRole('button', { name: 'Envoyer' }).click();
    await expect(drop.getByText(/existe déjà ici/)).toBeVisible();
    await drop.getByRole('button', { name: 'Remplacer (nouvelle version)' }).click();
    await expect(drop.getByText(/Nouvelle version reçue/)).toBeVisible();
  });

  test('restreint : choisit des agents et des directions nommés', async ({ page }) => {
    await mockApi(page);
    await page.goto('/documents/espaces/s-dr');
    const drop = page.locator('#deposer');
    await drop.getByLabel('Fichiers à déposer').setInputFiles({
      name: 'Note confidentielle.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4'),
    });
    await drop.getByRole('radio', { name: /Restreint/ }).check();
    await drop.getByLabel('Rechercher un agent').fill('fat');
    await drop.getByRole('button', { name: 'Ajouter Fatou Ndiaye' }).click();
    await expect(drop.getByRole('button', { name: 'Retirer Fatou Ndiaye' })).toBeVisible();
    await drop.getByRole('checkbox', { name: 'Direction des transports' }).check();
    const request = page.waitForRequest((r) =>
      r.url().endsWith('/api/documents/spaces/s-dr/files'),
    );
    await drop.getByRole('button', { name: 'Envoyer' }).click();
    const body = (await request).postData() ?? '';
    expect(body).toContain('restricted');
    expect(body).toContain('u-7');
    expect(body).toContain('d-dt');
  });

  test('fiche : versions, renommage, mise à la corbeille puis restauration', async ({ page }) => {
    await mockApi(page);
    await page.goto('/documents/espaces/s-dr');
    await page
      .getByRole('link', { name: 'Tableau de suivi des projets.xlsx', exact: true })
      .click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Tableau de suivi des projets.xlsx',
    );
    await expect(page.getByRole('table', { name: 'Versions' })).toContainText('Version 1');
    await expect(page.getByRole('link', { name: 'Télécharger', exact: true })).toHaveAttribute(
      'href',
      /\/download$/,
    );

    await page.getByLabel('Nouveau nom').fill('Suivi des projets 2026.xlsx');
    await page.getByRole('button', { name: 'Renommer' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Suivi des projets 2026.xlsx');
    await expect(page.getByText('Modification enregistrée.')).toBeVisible();

    await page.getByRole('button', { name: 'Mettre à la corbeille' }).click();
    await expect(page.getByText(/pourra être restauré pendant 30 jours/)).toBeVisible();
    await page.getByRole('button', { name: 'Mettre à la corbeille' }).click();
    await expect(page.getByText('Fichier mis à la corbeille.')).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Suivi des projets 2026.xlsx', exact: true }),
    ).toHaveCount(0);

    await page.getByRole('link', { name: 'Corbeille' }).click();
    await page.getByRole('button', { name: 'Restaurer Suivi des projets 2026.xlsx' }).click();
    await expect(page.getByText('Élément restauré.')).toBeVisible();
    await expect(page.getByText('La corbeille est vide.')).toBeVisible();
  });

  test('crée un dossier', async ({ page }) => {
    await mockApi(page);
    await page.goto('/documents/espaces/s-dr');
    await page.getByRole('button', { name: 'Nouveau dossier' }).click();
    await page.getByLabel('Nom du dossier').fill('Rapports');
    await page.getByRole('button', { name: 'Créer le dossier' }).click();
    await expect(page.getByRole('link', { name: 'Rapports' })).toBeVisible();
  });

  test('sans connexion : seulement le niveau « Ministère », sans dépôt ni « Mes fichiers »', async ({
    page,
  }) => {
    await mockApi(page, { authenticated: false });
    await page.goto('/documents/espaces/s-dr');
    await expect.poll(() => rowNames(page)).toEqual(['Procédure de demande d’accès VPN.pdf']);
    await expect(page.locator('#deposer')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Déposer un fichier' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Nouveau dossier' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Mes fichiers' })).toHaveCount(0);
    await page.goto('/documents/mes-fichiers');
    await expect(page.getByText('Connectez-vous pour accéder à cette page.')).toBeVisible();
  });

  test('l’espace d’une autre direction : consultation sans dépôt', async ({ page }) => {
    await mockApi(page);
    await page.goto('/documents/espaces/s-cab');
    await expect(
      page.getByRole('link', { name: 'Cabinet et Secrétariat général' }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#deposer')).toHaveCount(0);
  });
});
