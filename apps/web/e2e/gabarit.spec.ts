import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures';

test.beforeEach(async ({ page }) => {
  await mockApi(page);
});

const ROUTES = ['/', '/actualites', '/documents', '/outils', '/applications', '/admin'];

test.describe('gabarit — ordinateur', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1281, 'ordinateur seulement');

  test('onglets en briques conformes à la maquette (section 4)', async ({ page }) => {
    await page.goto('/');
    const bottom = page.getByTestId('row-bottom').locator('a, span[aria-disabled]');
    const top = page.getByTestId('row-top').locator('a, span[aria-disabled]');
    await expect(bottom).toHaveCount(7);
    await expect(top).toHaveCount(8);

    const rects = async (l: typeof bottom) =>
      l.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    const b = await rects(bottom);
    const t = await rects(top);

    // Tous les onglets font 168 px de large.
    for (const r of [...b, ...t]) expect(r.width).toBeCloseTo(168, 0);

    // Rangée du haut centrée sur l'axe : décalée d'un demi-onglet (84 px) par onglet d'écart (écailles si l'écart est impair).
    expect(t[0]!.left - b[0]!.left).toBeCloseTo((b.length - t.length) * 84, 0);

    // Les deux rangées sont centrées sur le même axe.
    const axis = (r: { left: number; right: number }[]) => (r[0]!.left + r.at(-1)!.right) / 2;
    expect(axis(t)).toBeCloseTo(axis(b), 0);

    // Rangée du haut enfoncée de 16 px derrière celle du bas ; partie visible ≈ 95 % de 44 px.
    expect(t[0]!.bottom - b[0]!.top).toBeCloseTo(16, 0);
    expect(t[0]!.height - 16).toBeCloseTo(41.8, 0);

    // Onglet du bas : 44 px de haut, coins supérieurs arrondis de 14 px.
    expect(b[0]!.height).toBeCloseTo(44, 0);
    const radius = await bottom.first().evaluate((e) => getComputedStyle(e).borderTopLeftRadius);
    expect(radius).toBe('14px');
  });

  test('onglet actif : fond blanc, texte vert foncé, gras', async ({ page }) => {
    await page.goto('/outils');
    const active = page.getByRole('link', { name: 'Outils informatiques' });
    await expect(active).toHaveAttribute('aria-current', 'page');
    const css = await active.evaluate((e) => {
      const s = getComputedStyle(e);
      return { bg: s.backgroundColor, color: s.color, weight: s.fontWeight };
    });
    expect(css).toEqual({ bg: 'rgb(255, 255, 255)', color: 'rgb(10, 61, 40)', weight: '600' });
  });

  test('survol : fond #1B7D55', async ({ page }) => {
    await page.goto('/');
    const tab = page
      .getByRole('link', { name: 'Documents' })
      .or(page.getByRole('link', { name: 'Partage de données' }));
    await tab.hover();
    await expect(tab).toHaveCSS('background-color', 'rgb(27, 125, 85)');
  });

  test('la navigation fonctionne entre les six pages', async ({ page }) => {
    await page.goto('/');
    for (const [name, h1] of [
      ['Actualités et annonces', 'Actualités et annonces'],
      ['Partage de données', 'Partage de données'],
      ['Outils informatiques', 'Outils informatiques'],
      ['Applications DSSI', 'Applications développées par la DSSI'],
      ['Administration', 'Administration des modules'],
      ['Accueil', 'Bonjour, Awa'],
    ] as const) {
      await page.getByRole('link', { name, exact: true }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(h1);
    }
  });

  test('seuil responsive : onglets à 1281 px, menu burger à 1280 px', async ({ page }) => {
    await page.setViewportSize({ width: 1281, height: 900 });
    await page.goto('/');
    await expect(page.getByTestId('tabs')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Menu' })).toBeHidden();
    // Les onglets resserrés tiennent dans la page, sans libellé coupé.
    const tabs = page.getByTestId('tabs').locator('a, span[aria-disabled]');
    const overflowing = await tabs.evaluateAll((els) =>
      els
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return e.scrollWidth > e.clientWidth || r.left < 0 || r.right > window.innerWidth;
        })
        .map((e) => e.textContent),
    );
    expect(overflowing).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.getByTestId('tabs')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible();
  });
});

test.describe('gabarit — téléphone', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) > 500, 'téléphone seulement');

  test('menu burger : 48 px, liste verticale, Échap ferme', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('tabs')).toBeHidden();
    const burger = page.getByRole('button', { name: 'Menu' });
    const box = await burger.boundingBox();
    expect(box!.width).toBeCloseTo(48, 0);
    expect(box!.height).toBeCloseTo(48, 0);

    await burger.click();
    const panel = page.getByRole('navigation', { name: 'Menu principal' });
    await expect(panel).toBeVisible();
    await expect(panel.getByText('MODULES COMPLÉMENTAIRES')).toBeVisible();
    for (const item of await panel.locator('li > a, li > span').all()) {
      expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    await expect(panel.getByRole('link', { name: 'Accueil' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(burger).toBeFocused();
  });

  test('pas de défilement horizontal de la page', async ({ page }) => {
    await page.goto('/');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('gabarit — tous écrans', () => {
  test('aucune ressource externe chargée (ENF-05) et police embarquée', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (u.origin !== 'http://localhost:4173' && u.protocol.startsWith('http'))
        external.push(r.url());
    });
    for (const route of ROUTES) await page.goto(route);
    expect(external).toEqual([]);
    const loaded = await page.evaluate(async () => {
      const weights = [400, 500, 600, 700];
      await Promise.all(weights.map((w) => document.fonts.load(`${w} 16px "IBM Plex Sans"`)));
      return weights.map((w) => document.fonts.check(`${w} 16px "IBM Plex Sans"`));
    });
    expect(loaded).toEqual([true, true, true, true]);
  });

  test('structure : lang fr, lien d’évitement, un seul h1, repères', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Aller au contenu' });
    await expect(skip).toBeFocused();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('header')).toHaveCount(1);
    await expect(page.locator('main')).toHaveCount(1);
    await expect(page.locator('footer')).toHaveCount(1);
  });

  test('route inconnue : page introuvable', async ({ page }) => {
    await page.goto('/nimporte-quoi');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page introuvable');
  });
});
