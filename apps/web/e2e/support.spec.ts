import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures';

test('Support : un agent crée une demande depuis le formulaire, au clavier, puis en voit le détail', async ({
  page,
}) => {
  await mockApi(page);
  let posted: Record<string, unknown> | null = null;
  await page.route('**/api/support/tickets', async (route) => {
    if (route.request().method() === 'POST') {
      posted = route.request().postDataJSON();
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 't1',
          reference: 'S-2026-0001',
          title: 'Imprimante du couloir',
          category: 'workstation',
          urgency: 'normal',
          status: 'new',
          requester: { id: 'u-1', firstName: 'Awa', lastName: 'Diop' },
          assignee: null,
          createdAt: '2026-11-20T09:00:00.000Z',
          updatedAt: '2026-11-20T09:00:00.000Z',
          description: 'Elle ne répond plus.',
          resolvedAt: null,
          closedAt: null,
          messages: [],
          attachments: [],
          abilities: { reply: true, close: true, manage: false },
        }),
      });
    }
    return route.fallback();
  });

  await page.goto('/support');
  await expect(page.getByRole('heading', { level: 1, name: 'Mes demandes' })).toBeVisible();
  await page.getByRole('link', { name: 'Nouvelle demande' }).click();
  await page.getByRole('button', { name: 'Envoyer la demande' }).click();
  await expect(page.getByText('Champ requis')).toHaveCount(2);
  await page.getByLabel('Objet').fill('Imprimante du couloir');
  await page.getByLabel('Description').fill('Elle ne répond plus.');
  await page.getByRole('button', { name: 'Envoyer la demande' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('S-2026-0001');
  expect(posted).toMatchObject({ title: 'Imprimante du couloir', urgency: 'normal' });
});

test('Support : sur téléphone, la liste et le détail ne défilent pas horizontalement', async ({
  page,
  viewport,
}) => {
  test.skip((viewport?.width ?? 1440) > 500, 'vérification propre au téléphone');
  await mockApi(page);
  for (const path of ['/support', '/support/toutes', '/support/t1']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});
