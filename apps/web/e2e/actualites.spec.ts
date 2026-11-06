import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures';

test.beforeEach(async ({ page }) => {
  await mockApi(page);
});

const mobile = (page: import('@playwright/test').Page) => (page.viewportSize()?.width ?? 0) <= 1280;

test.describe('Accueil (EF-10 à EF-14, API simulée)', () => {
  test('la page d’accueil reprend la maquette : salutation, à la une, accès rapides, actualités, agenda', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bonjour, Awa');
    await expect(page.getByRole('link', { name: 'Publier une actualité' })).toBeVisible();
    await expect(page.getByText('À LA UNE')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Accès rapides' }).getByRole('link')).toHaveCount(
      2,
    );
    await expect(page.getByRole('region', { name: 'Actualités récentes' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Agenda' }).getByText('NOV')).toBeVisible();
    // « À la une » s'affiche au-dessus des accès rapides.
    const pinned = await page.getByText('À LA UNE').boundingBox();
    const quick = await page
      .getByRole('heading', { level: 2, name: 'Accès rapides' })
      .boundingBox();
    expect(pinned!.y).toBeLessThan(quick!.y);
  });

  test('le bouton de l’accueil ouvre l’éditeur', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Publier une actualité' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nouvelle publication');
  });

  test('sur téléphone, l’accueil tient dans la largeur : une colonne, pas de défilement horizontal', async ({
    page,
  }) => {
    test.skip((page.viewportSize()?.width ?? 0) > 500, 'téléphone seulement');
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    const recent = await page.getByRole('region', { name: 'Actualités récentes' }).boundingBox();
    const agenda = await page.getByRole('region', { name: 'Agenda' }).boundingBox();
    expect(agenda!.y).toBeGreaterThan(recent!.y); // colonnes l'une sous l'autre
  });
});

test.describe('Cloche de notifications (EF-05)', () => {
  test('compteur, liste, ouverture d’une notification qui mène à la publication', async ({
    page,
  }) => {
    await page.goto('/');
    const bell = page.getByRole('button', { name: 'Notifications, 1 non lue' });
    await expect(bell).toBeVisible();
    await bell.click();
    await expect(page.getByText('Nouvelle annonce · non lue')).toBeVisible();
    await page.getByRole('button', { name: /Mise à jour de la politique/ }).click();
    await expect(page).toHaveURL(/\/actualites\/p-1$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Mise à jour de la politique',
    );
    await expect(page.getByRole('button', { name: 'Notifications' })).toBeVisible(); // plus de non-lue
  });

  test('« Tout marquer comme lu » et fermeture par Échap', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Notifications, 1 non lue/ }).click();
    await page.getByRole('button', { name: 'Tout marquer comme lu' }).click();
    await expect(page.getByRole('button', { name: 'Notifications' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { level: 2, name: 'Notifications' })).toHaveCount(0);
  });
});

test.describe('Actualités (API simulée)', () => {
  test('liste filtrable par catégorie, puis lecture', async ({ page }) => {
    await page.goto('/actualites');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Actualités et annonces');
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(2);
    await page
      .getByRole('navigation', { name: 'Filtrer par catégorie' })
      .getByRole('link', { name: 'Notes de service' })
      .click();
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(1);
    await page.getByRole('link', { name: /Calendrier de la campagne/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Calendrier de la campagne',
    );
    await expect(page.getByLabel('Référence N° 12/2026')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Sous-titre' })).toBeVisible();
  });

  test('rédaction avec le vrai éditeur de texte riche : mise en forme, enregistrement, soumission', async ({
    page,
  }) => {
    let sent: Record<string, string> | undefined;
    page.on('request', (r) => {
      if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/news')
        sent = r.postDataJSON();
    });
    await page.goto('/actualites/nouvelle');
    await page.getByLabel('Titre', { exact: true }).fill('Maintenance de la messagerie');

    const editor = page.getByRole('textbox', { name: 'Texte de la publication' });
    await editor.click();
    // Après un bouton de la barre d'outils, le focus revient dans le texte : on l'attend avant de saisir.
    await page.getByRole('button', { name: 'Titre', exact: true }).click();
    await expect(editor).toBeFocused();
    await page.keyboard.type('Interruption de service');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Gras' }).click();
    await expect(editor).toBeFocused();
    await expect(page.getByRole('button', { name: 'Gras' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.keyboard.type('Vendredi soir');
    await page.getByRole('button', { name: 'Gras' }).click();
    await expect(editor).toBeFocused();
    await expect(page.getByRole('button', { name: 'Gras' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await page.keyboard.type(', la messagerie sera indisponible.');

    await page.getByRole('button', { name: 'Enregistrer et soumettre pour validation' }).click();
    await expect(page.getByText('Publication soumise à validation.')).toBeVisible();
    expect(sent?.title).toBe('Maintenance de la messagerie');
    expect(sent?.body).toContain('<h2>Interruption de service</h2>');
    expect(sent?.body).toContain('<strong>Vendredi soir</strong>');
    expect(sent?.body).toContain(', la messagerie sera indisponible.');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Interruption de service' }),
    ).toBeVisible();
  });

  test('l’éditeur se pilote au clavier : bouton activé par Entrée, le focus revient dans le texte', async ({
    page,
  }) => {
    await page.goto('/actualites/nouvelle');
    const editor = page.getByRole('textbox', { name: 'Texte de la publication' });
    await page.getByRole('button', { name: 'Liste à puces' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Liste à puces' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(editor).toBeFocused();
    await page.keyboard.type('Premier point');
    await expect(editor.locator('ul > li')).toHaveText('Premier point');
    // Tab sort de l'éditeur (pas de piège au clavier, EA-01).
    await page.keyboard.press('Tab');
    await expect(editor).not.toBeFocused();
  });

  test('le texte collé avec du code dangereux est neutralisé par l’éditeur', async ({ page }) => {
    await page.goto('/actualites/nouvelle');
    const editor = page.getByRole('textbox', { name: 'Texte de la publication' });
    await editor.click();
    await editor.evaluate((el) => {
      const data = new DataTransfer();
      data.setData(
        'text/html',
        '<p onclick="alert(1)">Bonjour <img src=x onerror=alert(1)><script>alert(1)</script></p>',
      );
      el.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      );
    });
    const html = await editor.innerHTML();
    expect(html).not.toMatch(/<script|<img|onclick|onerror/i);
    await expect(editor).toContainText('Bonjour');
  });

  test('circuit de validation : un éditeur publie la soumission d’un autre, puis la refuse avec un motif', async ({
    page,
  }) => {
    await page.goto('/actualites/a-valider');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('À valider');
    await page.getByRole('link', { name: /Atelier de sensibilisation/ }).click();
    await expect(page.getByText('Soumise à validation', { exact: true }).first()).toBeVisible();

    await page.getByRole('button', { name: 'Refuser' }).click();
    await page.getByLabel('Motif du refus').fill('À compléter avec la date.');
    await page.getByRole('button', { name: 'Confirmer le refus' }).click();
    await expect(page.getByText('Publication refusée : l’auteur est prévenu.')).toBeVisible();
    await expect(page.getByText(/À compléter avec la date\./)).toBeVisible();
  });

  test('publication : panneau avec épinglage, état « Publiée », puis archivage', async ({
    page,
  }) => {
    await page.goto('/actualites/s-1');
    await page.getByRole('button', { name: 'Publier', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Mettre à la une' }).check();
    await page.getByRole('button', { name: 'Confirmer la publication' }).click();
    await expect(page.getByText('Publication validée.')).toBeVisible();
    await page.getByRole('button', { name: 'Archiver' }).click();
    await expect(page.getByText('Publication archivée.')).toBeVisible();
    await expect(page.getByText('Archivée', { exact: true }).first()).toBeVisible();
  });

  test('mes publications : mon brouillon, supprimable en deux temps', async ({ page }) => {
    await page.goto('/actualites/mes-publications');
    await page.getByRole('link', { name: 'Mon brouillon de note' }).click();
    await page.getByRole('button', { name: 'Supprimer' }).click();
    await page.getByRole('button', { name: 'Confirmer la suppression' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mes publications');
    await expect(page.getByRole('link', { name: 'Mon brouillon de note' })).toHaveCount(0);
  });

  test('agenda : ajout d’un événement', async ({ page }) => {
    await page.goto('/actualites/agenda');
    await page.getByRole('button', { name: 'Ajouter un événement' }).click();
    await page.getByLabel('Intitulé').fill('Atelier de formation');
    await page.getByLabel('Date', { exact: true }).fill('2026-12-01');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByText('Événement enregistré.')).toBeVisible();
  });

  test('le sous-menu du module est présent selon les droits ; sur téléphone la page ne défile pas horizontalement', async ({
    page,
  }) => {
    await page.goto('/actualites');
    const nav = page.getByRole('navigation', { name: 'Actualités' });
    await expect(nav.getByRole('link')).toHaveText([
      'Actualités',
      'Mes publications',
      'À valider',
      'Agenda',
      'Catégories',
    ]);
    if ((page.viewportSize()?.width ?? 0) <= 500) {
      for (const path of [
        '/actualites',
        '/actualites/a-valider',
        '/actualites/agenda',
        '/actualites/categories',
        '/actualites/nouvelle',
        '/actualites/p-1',
      ]) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
          path,
        ).toBeLessThanOrEqual(0);
      }
    }
  });
});

void mobile;
