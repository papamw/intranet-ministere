import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures';

test('Documentation : la liste affiche le type, la référence et le statut ; le détail propose le téléchargement', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/documentation');
  await expect(page.getByRole('heading', { level: 1, name: 'Documentation' })).toBeVisible();
  const link = page.getByRole('link', { name: /Organisation de la direction des routes/ });
  await expect(link).toContainText('Décret');
  await expect(link).toContainText('En vigueur');
  await link.click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Organisation de la direction des routes' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /Télécharger : decret.pdf/ })).toHaveAttribute(
    'href',
    '/api/documentation/texts/d1/file',
  );
  await expect(page.getByRole('link', { name: /Ancien décret/ })).toBeVisible();
});

test('Documentation : un responsable crée un texte au clavier, champs vérifiés avant l’envoi', async ({
  page,
}) => {
  await mockApi(page);
  let posted: Record<string, unknown> | null = null;
  await page.route('**/api/documentation/texts', async (route) => {
    if (route.request().method() === 'POST') {
      posted = route.request().postDataJSON();
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'd1',
          title: 'Guide',
          kind: 'guide',
          reference: null,
          summary: 'Résumé du guide.',
          signedOn: null,
          effectiveOn: null,
          status: 'draft',
          publishedAt: null,
          updatedAt: '2026-11-20T09:00:00.000Z',
          file: null,
          replaces: null,
          replacedBy: null,
          abilities: { manage: true },
          downloads: 0,
        }),
      });
    }
    return route.fallback();
  });
  await page.goto('/documentation');
  await page.getByRole('link', { name: 'Nouveau texte' }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Champ requis')).toHaveCount(2);
  await page.getByLabel('Titre').fill('Guide du déplacement');
  await page.getByLabel('Type').selectOption('guide');
  await page.getByLabel('Résumé').fill('Résumé du guide.');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('heading', { name: 'Gestion' })).toBeVisible();
  expect(posted).toMatchObject({ title: 'Guide du déplacement', kind: 'guide', replacesId: null });
});

test('Documentation : sur téléphone, la liste, le détail et le formulaire ne défilent pas horizontalement', async ({
  page,
  viewport,
}) => {
  test.skip((viewport?.width ?? 1440) > 500, 'vérification propre au téléphone');
  await mockApi(page);
  for (const path of ['/documentation', '/documentation/d1', '/documentation/nouveau']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});
