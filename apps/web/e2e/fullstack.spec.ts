import { createHash } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Parcours réel : interface + API + PostgreSQL. Variables : FULLSTACK_URL, FULLSTACK_ID (matricule de
 * l'administrateur créé par `create-admin`) et FULLSTACK_PROVISIONAL_PASSWORD. Le test change ce mot de passe :
 * à n'exécuter que sur une pile jetable (scripts/fullstack-e2e.sh).
 */
const id = process.env.FULLSTACK_ID;
const provisional = process.env.FULLSTACK_PROVISIONAL_PASSWORD;
const FINAL = 'Mot-de-passe-definitif-2026';

test.skip(!id || !provisional, 'FULLSTACK_ID et FULLSTACK_PROVISIONAL_PASSWORD requis');
test.describe.configure({ mode: 'serial' });

async function signIn(page: Page, password: string) {
  await page.getByLabel('Matricule ou courriel').fill(id!);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

test('un visiteur lit sans connexion mais est renvoyé à la connexion pour agir ; un mauvais mot de passe est refusé', async ({
  page,
}) => {
  // Lecture libre (AD-11) : le menu et l'accueil s'ouvrent sans connexion ; l'administration et les écrans protégés non.
  expect((await page.request.get('/api/menu')).status()).toBe(200);
  expect((await page.request.get('/api/admin/modules')).status()).toBe(401);
  await page.goto('/mot-de-passe');
  await expect(page).toHaveURL(/\/connexion$/);
  await signIn(page, 'mauvais-mot-de-passe-1');
  await expect(page.getByRole('alert')).toContainText('Identifiant ou mot de passe incorrect');
});

test('le mot de passe provisoire doit être changé avant d’accéder à l’intranet', async ({
  page,
}) => {
  await page.goto('/connexion');
  await signIn(page, provisional!);
  await expect(page).toHaveURL(/\/mot-de-passe$/);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  // Le serveur applique la règle, pas seulement l'interface (ES-03).
  expect((await page.request.get('/api/menu')).status()).toBe(200);
  expect((await page.request.get('/api/admin/modules')).status()).toBe(403);

  await page.getByLabel('Mot de passe actuel').fill(provisional!);
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(FINAL);
  await page.getByLabel('Confirmer le nouveau mot de passe').fill(FINAL);
  await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
});

test('le menu vient de l’API : 6 onglets en bas, l’Annuaire, le Support, les Salles, les Formations, les Statistiques et la Documentation actifs, 2 emplacements « bientôt disponible » en haut et Contacts utiles en bas à droite', async ({
  page,
}) => {
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);

  const bottom = page.getByTestId('row-bottom').getByRole('link');
  await expect(bottom).toHaveText([
    'Accueil',
    'Actualités et annonces',
    'Partage de données',
    'Outils informatiques',
    'Applications DSSI',
    'Administration',
  ]);
  // « Contacts utiles » ferme la rangée du bas, à droite (emplacement désactivé, après Administration).
  const last = page.getByTestId('row-bottom').locator('a, span[aria-disabled]').last();
  await expect(last).toContainText('Contacts utiles');
  await expect(last).toHaveAttribute('aria-disabled', 'true');
  const top = page.getByTestId('row-top').locator('[aria-disabled="true"]');
  await expect(top).toHaveCount(2);
  await expect(page.getByTestId('row-top').getByRole('link', { name: /Support/ })).toBeVisible();
  await expect(
    page.getByTestId('row-top').getByRole('link', { name: 'Statistiques' }),
  ).toBeVisible();
  await page
    .getByTestId('row-top')
    .getByRole('link', { name: /Annuaire/ })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Annuaire des agents');
  await expect(page.getByRole('row', { name: /Awa DIOP/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Administrateur · DSSI/ })).toBeVisible();

  await page.getByTestId('row-bottom').getByRole('link', { name: 'Outils informatiques' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Outils informatiques');
});

test('désactiver un module le retire du menu sans redémarrage, et le réactiver le ramène', async ({
  page,
}) => {
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(
    page.getByTestId('row-bottom').getByRole('link', { name: 'Outils informatiques' }),
  ).toBeVisible();

  const profile = await (await page.request.get('/api/auth/me')).json();
  const patch = (enabled: boolean) =>
    page.request.patch('/api/admin/modules/tools', {
      data: { enabled },
      headers: { 'X-CSRF-Token': profile.csrfToken },
    });

  expect((await patch(false)).status()).toBe(200);
  await page.reload();
  await expect(
    page.getByTestId('row-bottom').getByRole('link', { name: 'Outils informatiques' }),
  ).toHaveCount(0);
  await page.goto('/outils');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page introuvable');

  expect((await patch(true)).status()).toBe(200);
  await page.goto('/outils');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Outils informatiques');
});

test('administration : désactiver un module depuis l’interface retire son onglet sans recharger', async ({
  page,
}) => {
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await page.getByTestId('row-bottom').getByRole('link', { name: 'Administration' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Administration des modules');

  const tab = page.getByTestId('row-bottom').getByRole('link', { name: 'Applications DSSI' });
  await expect(tab).toBeVisible();
  const card = page
    .getByRole('heading', { level: 3, name: 'Applications DSSI' })
    .locator('xpath=ancestor::article');
  await card.getByRole('checkbox', { name: 'Activé' }).click();
  await expect(page.getByText('Module « Applications DSSI » désactivé.')).toBeVisible();
  await expect(tab).toHaveCount(0);

  // Les modules du noyau ne peuvent pas être désactivés : le serveur le refuse aussi (409).
  const profile = await (await page.request.get('/api/auth/me')).json();
  const refused = await page.request.patch('/api/admin/modules/home', {
    data: { enabled: false },
    headers: { 'X-CSRF-Token': profile.csrfToken },
  });
  expect(refused.status()).toBe(409);

  await card.getByRole('checkbox', { name: 'Activé' }).click();
  await expect(tab).toBeVisible();
});

test('administration : créer un utilisateur depuis l’interface ; il doit changer son mot de passe provisoire', async ({
  page,
  browser,
}) => {
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
  await page.goto('/admin/utilisateurs');
  const matricule = `F-${Date.now()}`;
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  await page.getByLabel('Matricule', { exact: true }).fill(matricule);
  await page.getByLabel('Prénom').fill('Fatou');
  await page.getByLabel('Nom', { exact: true }).fill('Ndiaye');
  await page
    .getByLabel('Courriel', { exact: true })
    .fill(`${matricule.toLowerCase()}@example.test`);
  await page
    .getByLabel('Direction', { exact: true })
    .selectOption({ label: 'Direction des routes' });
  await page.getByRole('button', { name: 'Créer le compte' }).click();

  const secret = page
    .getByText('Mot de passe provisoire :')
    .locator('xpath=following-sibling::span[1]');
  await expect(secret).toBeVisible();
  const password = (await secret.textContent())!;
  expect(password).toMatch(/^[A-Za-z0-9_-]{20}$/);

  // Le nouvel agent se connecte avec ce mot de passe, dans un autre navigateur, et doit le changer.
  const other = await browser.newContext({
    baseURL: process.env.FULLSTACK_URL ?? 'http://localhost:8080',
  });
  const agent = await other.newPage();
  await agent.goto('/connexion');
  await agent.getByLabel('Matricule ou courriel').fill(matricule);
  await agent.getByLabel('Mot de passe').fill(password);
  await agent.getByRole('button', { name: 'Se connecter' }).click();
  await expect(agent).toHaveURL(/\/mot-de-passe$/);
  // Un agent n'a aucun accès à l'administration : refus côté serveur, pas seulement dans l'interface.
  expect((await agent.request.get('/api/admin/users')).status()).toBe(403);

  // Après avoir choisi son mot de passe, l'agent ne voit que les onglets de ses droits (critère d'acceptation de la phase 1).
  const personal = 'Agent-mot-de-passe-2026';
  await agent.getByLabel('Mot de passe actuel').fill(password);
  await agent.getByLabel('Nouveau mot de passe', { exact: true }).fill(personal);
  await agent.getByLabel('Confirmer le nouveau mot de passe').fill(personal);
  await agent.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await expect(agent.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
  await expect(agent.getByTestId('row-bottom').getByRole('link')).toHaveText([
    'Accueil',
    'Actualités et annonces',
    'Partage de données',
    'Outils informatiques',
    'Applications DSSI',
  ]);
  // Restent désactivés pour lui, en haut : Assistant et Médiathèque ; l'Annuaire, le Support, les Salles, les Formations et la Documentation sont actifs.
  await expect(agent.getByTestId('row-top').locator('[aria-disabled="true"]')).toHaveCount(2);
  await expect(
    agent.getByTestId('row-top').getByRole('link', { name: /Réservation de salles/ }),
  ).toBeVisible();
  await expect(agent.getByTestId('row-top').getByRole('link', { name: /Annuaire/ })).toBeVisible();
  await expect(agent.getByTestId('row-top').getByRole('link', { name: /Support/ })).toBeVisible();
  await agent.goto('/admin');
  await expect(agent.getByRole('heading', { level: 1 })).toHaveText('Page introuvable');
  await other.close();

  await page.getByRole('button', { name: 'Fermer' }).click();
  await page.getByLabel('Rechercher (matricule, nom, courriel)').fill(matricule);
  await expect(
    page.getByRole('table', { name: 'Liste des utilisateurs' }).getByRole('row'),
  ).toHaveCount(2);
  // L'agent a changé son mot de passe : son état n'est plus « Mot de passe provisoire ».
  const row = page.getByRole('table', { name: 'Liste des utilisateurs' }).getByRole('row').nth(1);
  await expect(row).toContainText('Ndiaye');
  await expect(row).toContainText('Actif');
});

test('administration : le journal d’audit montre les actions, sans mot de passe', async ({
  page,
}) => {
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
  await page.goto('/admin/journal');
  const table = page.getByRole('table', { name: 'Entrées du journal d’audit' });
  await expect(table.getByText('Utilisateur créé').first()).toBeVisible();
  await expect(table.getByText('Module désactivé').first()).toBeVisible();
  expect(await page.content()).not.toContain(FINAL);
});

/** Crée un compte par l'API d'administration, puis ouvre une session dans un navigateur séparé (changement du mot de passe provisoire compris). */
async function openSession(
  admin: Page,
  browser: Browser,
  who: { roles: string[]; first: string; departmentId?: string },
) {
  const profile = await (await admin.request.get('/api/auth/me')).json();
  const tag = `${who.first.slice(0, 1)}${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const created = await admin.request.post('/api/admin/users', {
    data: {
      employeeNumber: tag,
      firstName: who.first,
      lastName: 'TEST',
      email: `${tag.toLowerCase()}@example.test`,
      roles: who.roles,
      ...(who.departmentId ? { departmentId: who.departmentId } : {}),
    },
    headers: { 'X-CSRF-Token': profile.csrfToken },
  });
  expect(created.status()).toBe(201);
  const { provisionalPassword } = await created.json();

  const context = await browser.newContext({
    baseURL: process.env.FULLSTACK_URL ?? 'http://localhost:8080',
  });
  const page = await context.newPage();
  const csp: string[] = [];
  page.on('console', (m) => {
    if (/content security policy/i.test(m.text())) csp.push(m.text());
  });
  const final = `Perso-${who.first}-2026-ok`;
  await page.goto('/connexion');
  await page.getByLabel('Matricule ou courriel').fill(tag);
  await page.getByLabel('Mot de passe').fill(provisionalPassword);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.getByLabel('Mot de passe actuel').fill(provisionalPassword);
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(final);
  await page.getByLabel('Confirmer le nouveau mot de passe').fill(final);
  await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Bonjour, ${who.first}`);
  return { page, context, csp };
}

test('phase 2 — un éditeur publie une annonce : elle apparaît à l’accueil des agents, avec notification', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);

  const writer = await openSession(page, browser, {
    roles: ['agent', 'editor'],
    first: 'Rédacteur',
  });
  const reviewer = await openSession(page, browser, {
    roles: ['agent', 'editor'],
    first: 'Validateur',
  });
  const reader = await openSession(page, browser, { roles: ['agent'], first: 'Lecteur' });
  const title = `Maintenance de la messagerie ${Date.now()}`;

  // 1. Le rédacteur écrit avec le vrai éditeur (politique de sécurité de Nginx comprise) et soumet à validation.
  await writer.page.getByRole('link', { name: 'Publier une actualité' }).click();
  await writer.page.getByLabel('Titre', { exact: true }).fill(title);
  await writer.page.getByLabel('Catégorie').selectOption({ label: 'Informatique' });
  const editor = writer.page.getByRole('textbox', { name: 'Texte de la publication' });
  await editor.click();
  await writer.page.getByRole('button', { name: 'Gras' }).click();
  await expect(editor).toBeFocused();
  await writer.page.keyboard.type('Indisponibilité vendredi soir');
  await writer.page
    .getByRole('button', { name: 'Enregistrer et soumettre pour validation' })
    .click();
  await expect(writer.page.getByText('Publication soumise à validation.')).toBeVisible();
  await expect(writer.page.getByRole('heading', { level: 1 })).toHaveText(title);
  const postUrl = writer.page.url();
  const postId = postUrl.split('/').pop()!;

  // 2. Quatre yeux : le rédacteur ne peut pas valider sa propre publication (interface et serveur).
  await expect(writer.page.getByRole('button', { name: 'Publier', exact: true })).toHaveCount(0);
  const wProfile = await (await writer.page.request.get('/api/auth/me')).json();
  const own = await writer.page.request.post(`/api/news/${postId}/publish`, {
    data: {},
    headers: { 'X-CSRF-Token': wProfile.csrfToken },
  });
  expect(own.status()).toBe(403);

  // 3. L'autre éditeur est notifié, ouvre la notification, publie et met à la une.
  await expect(async () => {
    await reviewer.page.reload();
    await expect(
      reviewer.page.getByRole('button', { name: /Notifications, \d+ non lue/ }),
    ).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await reviewer.page.getByRole('button', { name: /Notifications, \d+ non lue/ }).click();
  await reviewer.page
    .getByRole('button', { name: new RegExp(title) })
    .first()
    .click();
  await expect(reviewer.page.getByRole('heading', { level: 1 })).toHaveText(title);
  await reviewer.page.getByRole('button', { name: 'Publier', exact: true }).click();
  await reviewer.page.getByRole('checkbox', { name: 'Mettre à la une' }).check();
  await reviewer.page.getByRole('button', { name: 'Confirmer la publication' }).click();
  await expect(reviewer.page.getByText('Publication validée.')).toBeVisible();

  // 4. L'agent la voit à l'accueil (à la une, actualités récentes) et reçoit une notification.
  await expect(async () => {
    await reader.page.reload();
    await expect(
      reader.page.getByRole('button', { name: /Notifications, \d+ non lue/ }),
    ).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(reader.page.getByText('À LA UNE')).toBeVisible();
  await expect(reader.page.getByRole('region', { name: title })).toBeVisible();
  await expect(
    reader.page
      .getByRole('region', { name: 'Actualités récentes' })
      .getByRole('link', { name: new RegExp(title) }),
  ).toBeVisible();

  await reader.page.getByRole('button', { name: /Notifications, \d+ non lue/ }).click();
  await reader.page
    .getByRole('button', { name: new RegExp(`Nouvelle annonce : « ${title}`) })
    .click();
  await expect(reader.page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(reader.page.getByText('Indisponibilité vendredi soir')).toBeVisible();
  await expect(
    reader.page.locator('strong', { hasText: 'Indisponibilité vendredi soir' }),
  ).toBeVisible();
  await expect(reader.page.getByRole('button', { name: 'Notifications' })).toBeVisible(); // lue : plus de badge
  await expect(reader.page.getByRole('button', { name: 'Publier', exact: true })).toHaveCount(0); // un agent ne modifie rien
  // Le rédacteur n'est notifié qu'une fois de la publication ; l'éditeur qui publie ne l'est pas.
  const notified = async (p: Page) =>
    (await (await p.request.get('/api/notifications?pageSize=50')).json()).items.filter(
      (n: { content: string }) => n.content.includes(title),
    );
  expect(
    (await notified(reviewer.page)).filter((n: { type: string }) => n.type === 'news.published'),
  ).toHaveLength(0);
  await expect
    .poll(
      async () =>
        (await notified(writer.page)).filter((n: { type: string }) => n.type === 'news.published')
          .length,
    )
    .toBe(1);

  // 5. Désactiver le module Actualités retire ses blocs de l'accueil, sans redémarrage ; le réactiver les ramène.
  const aProfile = await (await page.request.get('/api/auth/me')).json();
  const toggle = (enabled: boolean) =>
    page.request.patch('/api/admin/modules/news', {
      data: { enabled },
      headers: { 'X-CSRF-Token': aProfile.csrfToken },
    });
  expect((await toggle(false)).status()).toBe(200);
  await reader.page.goto('/');
  await expect(reader.page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
  await expect(reader.page.getByText('À LA UNE')).toHaveCount(0);
  await expect(reader.page.getByRole('region', { name: 'Actualités récentes' })).toHaveCount(0);
  expect((await toggle(true)).status()).toBe(200);
  await reader.page.reload();
  await expect(reader.page.getByRole('region', { name: 'Actualités récentes' })).toBeVisible();

  // Aucune violation de la politique de sécurité du contenu pendant tout le parcours (éditeur compris).
  expect([...writer.csp, ...reviewer.csp, ...reader.csp]).toEqual([]);
  await Promise.all([writer.context.close(), reviewer.context.close(), reader.context.close()]);
});

// Chaîne de test EICAR : inoffensive, reconnue par tous les antivirus (ClamAV compris).
const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
);

test('phase 3 — un fichier infecté est mis en quarantaine ; un agent n’ouvre pas le fichier d’une autre direction', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
  const admin = await (await page.request.get('/api/auth/me')).json();
  const { items: departments } = await (await page.request.get('/api/admin/departments')).json();
  const [deptA, deptB] = departments as { id: string }[];

  const depositor = await openSession(page, browser, {
    roles: ['agent', 'contributor'],
    first: 'Deposant',
    departmentId: deptA!.id,
  });
  const colleague = await openSession(page, browser, {
    roles: ['agent'],
    first: 'Collegue',
    departmentId: deptA!.id,
  });
  const outsider = await openSession(page, browser, {
    roles: ['agent'],
    first: 'Externe',
    departmentId: deptB!.id,
  });
  const csrf = async (p: Page) => (await (await p.request.get('/api/auth/me')).json()).csrfToken;
  const dCsrf = await csrf(depositor.page);

  const spaces = (await (await depositor.page.request.get('/api/documents/spaces')).json())
    .items as { id: string; mine: boolean }[];
  const space = spaces.find((x) => x.mine)!;
  const upload = (name: string, buffer: Buffer) =>
    depositor.page.request.post(`/api/documents/spaces/${space.id}/files`, {
      headers: { 'X-CSRF-Token': dCsrf },
      multipart: {
        file: { name, mimeType: 'application/octet-stream', buffer },
        accessLevel: 'department',
      },
    });
  const stamp = Date.now();
  const clean = await upload(`budget-${stamp}.pdf`, PDF);
  expect(clean.status()).toBe(201);
  const infected = await upload(`virus-${stamp}.txt`, Buffer.from(EICAR));
  expect(infected.status()).toBe(201);
  const cleanId = (await clean.json()).id as string;
  const infectedId = (await infected.json()).id as string;

  // 1. Le vrai ClamAV analyse : le fichier sain est publié, EICAR est mis en quarantaine.
  const statusOf = async (id: string) => {
    const list = await (await depositor.page.request.get('/api/documents/mine?pageSize=50')).json();
    return list.items.find((f: { id: string }) => f.id === id)?.status as string | undefined;
  };
  await expect
    .poll(() => statusOf(infectedId), { timeout: 150_000, intervals: [2_000] })
    .toBe('infected');
  await expect.poll(() => statusOf(cleanId), { timeout: 60_000, intervals: [2_000] }).toBe('clean');

  // 2. Le fichier infecté n'est servi à personne, l'administrateur compris ; le déposant est notifié.
  for (const who of [depositor, colleague, outsider]) {
    expect(
      (await who.page.request.get(`/api/documents/files/${infectedId}/download`)).status(),
    ).toBe(404);
  }
  expect((await page.request.get(`/api/documents/files/${infectedId}/download`)).status()).toBe(
    404,
  );
  await expect
    .poll(async () => {
      const n = await (await depositor.page.request.get('/api/notifications?pageSize=50')).json();
      return n.items.some((x: { type: string }) => x.type === 'documents.quarantined');
    })
    .toBe(true);

  // 3. L'administrateur voit le fichier dans Administration > Fichiers.
  await page.goto('/admin/fichiers');
  const table = page.getByRole('table', { name: 'Fichiers déposés' });
  await expect(table.getByText(`virus-${stamp}.txt`)).toBeVisible();
  await expect(table.getByText(/Eicar/i).first()).toBeVisible();

  // 4. Un agent de la même direction ouvre le fichier sain ; un agent d'une autre direction reçoit 404 (ES-03).
  const ok = await colleague.page.request.get(`/api/documents/files/${cleanId}/download`);
  expect(ok.status()).toBe(200);
  expect(ok.headers()['content-disposition']).toContain('attachment');
  expect(ok.headers()['x-content-type-options']).toBe('nosniff');
  expect((await outsider.page.request.get(`/api/documents/files/${cleanId}`)).status()).toBe(404);
  expect(
    (await outsider.page.request.get(`/api/documents/files/${cleanId}/download`)).status(),
  ).toBe(404);
  const seen = await (
    await outsider.page.request.get(`/api/documents/spaces/${space.id}/files?pageSize=100`)
  ).json();
  expect(JSON.stringify(seen)).not.toContain(`budget-${stamp}.pdf`);

  // 5. Le fichier infecté est tracé au journal d'audit.
  const audit = await (
    await page.request.get('/api/admin/audit?action=core.files.quarantined&pageSize=50')
  ).json();
  expect(admin.csrfToken).toBeTruthy();
  // L'audit porte l'identifiant du fichier stocké (noyau), pas celui du document : on retrouve le nom et la signature.
  expect(JSON.stringify(audit)).toContain(`virus-${stamp}.txt`);
  expect(JSON.stringify(audit)).toContain('Eicar-Test-Signature');

  expect([...depositor.csp, ...colleague.csp, ...outsider.csp]).toEqual([]);
  await Promise.all([
    depositor.context.close(),
    colleague.context.close(),
    outsider.context.close(),
  ]);
});

test('phase 4 — un outil est ajouté, téléchargé et son empreinte vérifiée ; une application est créée et son lien s’ouvre', async ({
  page,
  browser,
  playwright,
}) => {
  test.setTimeout(240_000);
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
  const adminCsrf = (await (await page.request.get('/api/auth/me')).json()).csrfToken as string;
  const headers = { 'X-CSRF-Token': adminCsrf };
  const stamp = Date.now();

  // 1. L'administrateur ajoute un outil et dépose un exécutable (faux, mais de type réel « exécutable Windows »).
  const { items: categories } = await (await page.request.get('/api/tools/categories')).json();
  const created = await page.request.post('/api/tools', {
    headers,
    data: {
      name: `Outil ${stamp}`,
      abbreviation: 'OT',
      categoryId: categories[0].id,
      description: 'Outil créé par le parcours réel.',
      platforms: ['Windows'],
    },
  });
  expect(created.status()).toBe(201);
  const toolId = (await created.json()).id as string;
  const exe = Buffer.alloc(2048);
  exe.write('MZ');
  exe.writeUInt32LE(0x80, 0x3c);
  exe.write('PE\0\0', 0x80, 'latin1');
  exe.write(`parcours-reel-${stamp}`, 0x200, 'latin1');
  const uploaded = await page.request.post(`/api/tools/${toolId}/versions`, {
    headers,
    multipart: {
      version: '1.0.0',
      file: { name: 'setup.exe', mimeType: 'application/octet-stream', buffer: exe },
    },
  });
  expect(uploaded.status()).toBe(201);
  const expected = createHash('sha256').update(exe).digest('hex');
  expect((await uploaded.json()).sha256).toBe(expected);

  // 2. Le vrai ClamAV analyse le fichier : tant qu'il n'est pas sain, un agent ne le voit pas.
  await expect
    .poll(
      async () =>
        ((await (await page.request.get(`/api/tools/${toolId}`)).json()).latest
          ?.scanStatus as string) ?? '',
      { timeout: 150_000, intervals: [2_000] },
    )
    .toBe('clean');

  // 3. Un agent connecté voit la carte, l'empreinte et les commandes de vérification, puis télécharge.
  const agent = await openSession(page, browser, { roles: ['agent'], first: 'Agent' });
  await agent.page.goto('/outils');
  const card = agent.page.getByRole('article', { name: `Outil ${stamp}` });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Empreinte SHA-256' }).click();
  await expect(card.getByText(expected)).toBeVisible();
  await expect(card.getByText('certutil -hashfile setup.exe SHA256')).toBeVisible();
  await expect(card.getByText('sha256sum setup.exe')).toBeVisible();

  const download = await agent.page.request.get(`/api/tools/${toolId}/download`);
  expect(download.status()).toBe(200);
  expect(download.headers()['content-disposition']).toContain('attachment');
  expect(download.headers()['x-content-type-options']).toBe('nosniff');
  // C'est ce que `certutil -hashfile` calcule sur le fichier téléchargé : la même empreinte que celle affichée.
  expect(
    createHash('sha256')
      .update(await download.body())
      .digest('hex'),
  ).toBe(expected);

  // 4. Un visiteur lit et télécharge comme un agent ; seul l'administrateur ajoute (ES-06).
  const visitor = await playwright.request.newContext({
    baseURL: process.env.FULLSTACK_URL ?? 'http://localhost:8080',
  });
  expect((await visitor.get('/api/tools')).status()).toBe(200);
  // Les outils sont à la portée de tous : un visiteur télécharge aussi, et obtient le même fichier.
  const anonymous = await visitor.get(`/api/tools/${toolId}/download`);
  expect(anonymous.status()).toBe(200);
  expect(
    createHash('sha256')
      .update(await anonymous.body())
      .digest('hex'),
  ).toBe(expected);
  await visitor.dispose();
  const agentCsrf = (await (await agent.page.request.get('/api/auth/me')).json())
    .csrfToken as string;
  expect(
    (
      await agent.page.request.post('/api/tools', {
        headers: { 'X-CSRF-Token': agentCsrf },
        data: {
          name: 'Pirate',
          abbreviation: 'PI',
          categoryId: categories[0].id,
          description: 'Interdit.',
          platforms: ['Windows'],
        },
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await agent.page.request.post(`/api/tools/${toolId}/versions`, {
        headers: { 'X-CSRF-Token': agentCsrf },
        multipart: {
          version: '9.9.9',
          file: { name: 'x.exe', mimeType: 'application/octet-stream', buffer: exe },
        },
      })
    ).status(),
  ).toBe(403);

  // 5. L'administrateur crée une application ; son lien s'ouvre (le clic est compté puis redirigé par le serveur).
  const { items: domains } = await (await page.request.get('/api/applications/domains')).json();
  const target = new URL('/api/health', process.env.FULLSTACK_URL ?? 'http://localhost:8080').href;
  const appCreated = await page.request.post('/api/applications', {
    headers,
    data: {
      name: `Application ${stamp}`,
      abbreviation: 'AP',
      domainId: domains[0].id,
      description: 'Application créée par le parcours réel.',
      service: 'DSSI',
      url: target,
    },
  });
  expect(appCreated.status()).toBe(201);
  const appId = (await appCreated.json()).id as string;
  const maint = await page.request.post('/api/applications', {
    headers,
    data: {
      name: `Maintenance ${stamp}`,
      abbreviation: 'MT',
      domainId: domains[0].id,
      description: 'Application en maintenance.',
      service: 'DSSI',
      url: target,
      status: 'maintenance',
    },
  });
  const maintId = (await maint.json()).id as string;

  await agent.page.goto('/applications');
  const appCard = agent.page.getByRole('article', { name: `Application ${stamp}` });
  await expect(appCard).toBeVisible();
  const [popup] = await Promise.all([
    agent.page.waitForEvent('popup'),
    appCard.getByRole('link', { name: /Accéder à/ }).click(),
  ]);
  await popup.waitForLoadState();
  expect(new URL(popup.url()).pathname).toBe('/api/health');
  await popup.close();
  await expect(
    agent.page.getByRole('article', { name: `Maintenance ${stamp}` }).getByRole('button', {
      name: 'Accéder à l’application',
    }),
  ).toBeDisabled();
  expect(
    (
      await agent.page.request.get(`/api/applications/${maintId}/open`, { maxRedirects: 0 })
    ).status(),
  ).toBe(403);
  const listed = (await (await page.request.get('/api/applications')).json()).items.find(
    (a: { id: string }) => a.id === appId,
  );
  expect(listed.clicks).toBe(1);
  // L'adresse d'accès n'est montrée qu'à l'administrateur.
  const forAgent = (await (await agent.page.request.get('/api/applications')).json()).items.find(
    (a: { id: string }) => a.id === appId,
  );
  expect(forAgent.url).toBeUndefined();

  // 6. Les actions sensibles sont au journal d'audit, et aucune règle de sécurité du navigateur n'a été violée.
  const audit = await (await page.request.get('/api/admin/audit?pageSize=100')).json();
  const actions = audit.items.map((a: { action: string }) => a.action);
  expect(actions).toEqual(
    expect.arrayContaining([
      'tools.created',
      'tools.version_added',
      'tools.downloaded',
      'applications.created',
    ]),
  );
  expect(agent.csp).toEqual([]);
  await agent.context.close();
});

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

test('phase 5 — la recherche ne renvoie jamais un contenu interdit ; import CSV, export du journal et paramètres', async ({
  page,
  browser,
  playwright,
}) => {
  test.setTimeout(300_000);
  const base = process.env.FULLSTACK_URL ?? 'http://localhost:8080';
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
  const adminCsrf = (await (await page.request.get('/api/auth/me')).json()).csrfToken as string;
  const headers = { 'X-CSRF-Token': adminCsrf };
  const { items: departments } = await (await page.request.get('/api/admin/departments')).json();
  const [deptA, deptB] = departments as { id: string; code: string }[];
  const tag = 'zebulon' + Date.now().toString(36);

  // 1. Trois fichiers de niveaux d'accès différents, déposés dans l'espace d'une direction et analysés par ClamAV.
  const depositor = await openSession(page, browser, {
    roles: ['agent', 'contributor'],
    first: 'Deposant',
    departmentId: deptA!.id,
  });
  const colleague = await openSession(page, browser, {
    roles: ['agent'],
    first: 'Collegue',
    departmentId: deptA!.id,
  });
  const outsider = await openSession(page, browser, {
    roles: ['agent'],
    first: 'Externe',
    departmentId: deptB!.id,
  });
  const csrf = async (p: Page) => (await (await p.request.get('/api/auth/me')).json()).csrfToken;
  const dCsrf = await csrf(depositor.page);
  const spaces = (await (await depositor.page.request.get('/api/documents/spaces')).json())
    .items as { id: string; mine: boolean }[];
  const space = spaces.find((x) => x.mine)!;
  const levels = { ministere: 'ministry', direction: 'department', restreint: 'restricted' };
  for (const [suffix, accessLevel] of Object.entries(levels)) {
    const res = await depositor.page.request.post(`/api/documents/spaces/${space.id}/files`, {
      headers: { 'X-CSRF-Token': dCsrf },
      multipart: {
        file: { name: `${tag}-${suffix}.pdf`, mimeType: 'application/octet-stream', buffer: PDF },
        accessLevel,
      },
    });
    expect(res.status()).toBe(201);
  }
  await expect
    .poll(
      async () => {
        const list = await (
          await depositor.page.request.get('/api/documents/mine?pageSize=50')
        ).json();
        return list.items.filter(
          (f: { name: string; status?: string }) => f.name.startsWith(tag) && f.status === 'clean',
        ).length;
      },
      { timeout: 150_000, intervals: [2_000] },
    )
    .toBe(3);

  // 2. Chaque profil ne trouve que ce qu'il a le droit de voir (le texte cherché est identique pour tous).
  const documentsFor = async (request: Page['request']) => {
    const body = await (await request.get(`/api/search?q=${tag}`)).json();
    const group = body.groups.find((g: { type: string }) => g.type === 'documents');
    return ((group?.hits ?? []) as { title: string }[]).map((h) => h.title).sort();
  };
  const all = [`${tag}-direction.pdf`, `${tag}-ministere.pdf`, `${tag}-restreint.pdf`];
  expect(await documentsFor(depositor.page.request)).toEqual(all);
  expect(await documentsFor(colleague.page.request)).toEqual([
    `${tag}-direction.pdf`,
    `${tag}-ministere.pdf`,
  ]);
  expect(await documentsFor(outsider.page.request)).toEqual([`${tag}-ministere.pdf`]);
  const visitor = await playwright.request.newContext({ baseURL: base });
  expect(await documentsFor(visitor)).toEqual([`${tag}-ministere.pdf`]);
  expect((await visitor.get('/api/search?q=a')).status()).toBe(400);

  // 3. Dans l'interface, la barre du haut mène aux mêmes résultats, et rien d'interdit n'y apparaît.
  await outsider.page.goto('/');
  await outsider.page.getByRole('searchbox', { name: 'Recherche' }).fill(tag);
  await outsider.page.keyboard.press('Enter');
  await expect(outsider.page.getByRole('heading', { level: 1 })).toHaveText(
    `Résultats pour « ${tag} »`,
  );
  await expect(outsider.page.getByRole('link', { name: `${tag}-ministere.pdf` })).toBeVisible();
  await expect(outsider.page.getByText(`${tag}-direction.pdf`)).toHaveCount(0);
  await expect(outsider.page.getByText(`${tag}-restreint.pdf`)).toHaveCount(0);

  // 4. Import CSV : un fichier invalide ne crée rien ; un fichier valide crée les comptes, à mot de passe provisoire.
  const header = 'matricule;prenom;nom;courriel;direction;roles';
  const rowA = `${tag}-a;Awa;IMPORT;${tag}-a@example.test;${deptA!.code};agent`;
  const rowB = `${tag}-b;Bara;IMPORT;${tag}-b@example.test;;agent|contributor`;
  const rowBad = `${tag}-c;Bad;IMPORT;pas-un-courriel;INCONNUE;agent`;
  const bad = await page.request.post('/api/admin/users/import', {
    headers,
    data: { csv: [header, rowA, rowBad].join('\n') },
  });
  expect(bad.status()).toBe(400);
  const good = await page.request.post('/api/admin/users/import', {
    headers,
    data: { csv: [header, rowA, rowB].join('\n') },
  });
  expect(good.status()).toBe(201);
  const accounts = (await good.json()).accounts as {
    employeeNumber: string;
    provisionalPassword: string;
  }[];
  expect(accounts).toHaveLength(2);
  const imported = await playwright.request.newContext({ baseURL: base });
  const login = await imported.post('/api/auth/login', {
    data: { identifier: accounts[0]!.employeeNumber, password: accounts[0]!.provisionalPassword },
  });
  expect(login.status()).toBe(200);
  expect((await login.json()).mustChangePassword).toBe(true);
  await imported.dispose();

  // 5. Export du journal : filtré, en CSV, sans mot de passe, et lui-même tracé.
  const exported = await page.request.get('/api/admin/audit/export?action=user.imported');
  expect(exported.status()).toBe(200);
  expect(exported.headers()['content-disposition']).toContain('attachment');
  const csv = await exported.text();
  expect(csv.startsWith('﻿')).toBe(true);
  expect(csv).toContain('user.imported');
  for (const a of accounts) expect(csv).not.toContain(a.provisionalPassword);
  const traced = await (await page.request.get('/api/admin/audit?action=audit.exported')).json();
  expect(traced.total).toBeGreaterThan(0);

  // 6. Paramètres : le nom change tout de suite pour tous, le logo n'est servi qu'une fois analysé.
  const before = await (await page.request.get('/api/admin/settings')).json();
  const newName = `Ministère d’essai ${tag}`;
  try {
    const renamed = await page.request.patch('/api/admin/settings', {
      headers,
      data: { ministryName: newName },
    });
    expect(renamed.status()).toBe(200);
    expect((await (await visitor.get('/api/branding')).json()).name).toBe(newName);
    const tooBig = await page.request.patch('/api/admin/settings', {
      headers,
      data: { maxFileSizeMb: 5000 },
    });
    expect(tooBig.status()).toBe(400);
    const logo = await page.request.post('/api/admin/settings/logo', {
      headers,
      multipart: { file: { name: 'logo.png', mimeType: 'image/png', buffer: PNG_1X1 } },
    });
    expect(logo.status()).toBe(201);
    await expect
      .poll(async () => (await (await visitor.get('/api/branding')).json()).logoUrl, {
        timeout: 150_000,
        intervals: [2_000],
      })
      .toMatch(/^\/api\/branding\/logo\?v=/);
    const served = await visitor.get('/api/branding/logo');
    expect(served.status()).toBe(200);
    expect(served.headers()['content-type']).toContain('image/png');
    // L'interface affiche le nom et le logo choisis, y compris pour un visiteur.
    const anonymous = await browser.newContext({ baseURL: base });
    const view = await anonymous.newPage();
    await view.goto('/');
    await expect(view.getByText(newName)).toBeVisible();
    await expect(view.locator('header img[src^="/api/branding/logo"]')).toHaveCount(1);
    await anonymous.close();
  } finally {
    await page.request.delete('/api/admin/settings/logo', { headers });
    await page.request.patch('/api/admin/settings', {
      headers,
      data: { ministryName: before.ministryName },
    });
  }

  expect([...depositor.csp, ...colleague.csp, ...outsider.csp]).toEqual([]);
  await visitor.dispose();
  await Promise.all([
    depositor.context.close(),
    colleague.context.close(),
    outsider.context.close(),
  ]);
});

test('documentation — un texte se publie avec son fichier analysé ; un agent le lit ; un texte qui en remplace un autre l’abroge ; un fichier infecté est bloqué', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
  const editor = await openSession(page, browser, {
    roles: ['agent', 'editor'],
    first: 'Responsable',
  });
  const reader = await openSession(page, browser, { roles: ['agent'], first: 'Lecteur' });
  const stamp = Date.now();
  const title = `Décret d’organisation ${stamp}`;
  const csrf = async (p: typeof page) =>
    (await (await p.request.get('/api/auth/me')).json()).csrfToken;
  const eCsrf = await csrf(editor.page);

  // 1. Le responsable crée le texte avec son vrai fichier, par le formulaire.
  await editor.page.goto('/documentation/nouveau');
  await editor.page.getByLabel('Titre').fill(title);
  await editor.page.getByLabel('Type').selectOption('decree');
  await editor.page.getByLabel('Référence officielle').fill(`Décret n° 2026-${stamp % 10000}`);
  await editor.page.getByLabel('Résumé').fill('Fixe l’organisation de la direction.');
  await editor.page.getByLabel('Date d’entrée en vigueur').fill('2026-03-01');
  await editor.page.getByLabel('Fichier du texte').setInputFiles({
    name: `decret-${stamp}.pdf`,
    mimeType: 'application/pdf',
    buffer: PDF,
  });
  await editor.page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(editor.page.getByRole('heading', { level: 1 })).toHaveText(title);
  const textId = editor.page.url().split('/').pop()!;

  // 2. Brouillon : invisible du lecteur ; la publication attend l'analyse antivirus du vrai ClamAV.
  expect((await reader.page.request.get(`/api/documentation/texts/${textId}`)).status()).toBe(404);
  await expect(async () => {
    await editor.page.reload();
    await expect(editor.page.getByText(/— Analysé/)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 150_000, intervals: [3_000] });
  await editor.page.getByRole('button', { name: 'Publier' }).click();
  await expect(editor.page.getByText('Texte publié.')).toBeVisible();

  // 3. Le lecteur le trouve, l'ouvre et télécharge un fichier analysé ; le responsable voit le compteur.
  await reader.page.goto('/documentation');
  await reader.page.getByRole('searchbox', { name: 'Rechercher un texte' }).fill(String(stamp));
  await reader.page.getByRole('button', { name: 'Rechercher' }).click();
  await reader.page.getByRole('link', { name: new RegExp(title) }).click();
  await expect(reader.page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(reader.page.getByRole('heading', { name: 'Gestion' })).toHaveCount(0);
  const dl = await reader.page.request.get(`/api/documentation/texts/${textId}/file`);
  expect(dl.status()).toBe(200);
  expect(Buffer.from(await dl.body()).equals(PDF)).toBe(true);
  const seenByEditor = await (
    await editor.page.request.get(`/api/documentation/texts/${textId}`)
  ).json();
  expect(seenByEditor.downloads).toBe(1);

  // 4. Un nouveau texte remplace le premier : à sa publication, l'ancien est abrogé et les deux sont reliés.
  const created = await editor.page.request.post('/api/documentation/texts', {
    headers: { 'X-CSRF-Token': eCsrf },
    data: {
      title: `${title} (version 2)`,
      kind: 'decree',
      summary: 'Nouvelle organisation.',
      replacesId: textId,
    },
  });
  expect(created.status()).toBe(201);
  const nextId = (await created.json()).id as string;
  const upload = (id: string, name: string, buffer: Buffer) =>
    editor.page.request.post(`/api/documentation/texts/${id}/file`, {
      headers: { 'X-CSRF-Token': eCsrf },
      multipart: { file: { name, mimeType: 'application/octet-stream', buffer } },
    });
  expect((await upload(nextId, `v2-${stamp}.pdf`, PDF)).status()).toBe(201);
  const scanOf = async (id: string) =>
    (await (await editor.page.request.get(`/api/documentation/texts/${id}`)).json()).file
      ?.scanStatus as string | undefined;
  await expect.poll(() => scanOf(nextId), { timeout: 150_000, intervals: [2_000] }).toBe('clean');
  const publish = await editor.page.request.post(`/api/documentation/texts/${nextId}/publish`, {
    headers: { 'X-CSRF-Token': eCsrf },
    data: {},
  });
  expect(publish.status()).toBe(200);
  await reader.page.goto(`/documentation/${textId}`);
  await expect(reader.page.getByText('Abrogé').first()).toBeVisible();
  await expect(
    reader.page.getByRole('link', { name: new RegExp(`${title} \\(version 2\\)`) }),
  ).toBeVisible();

  // 5. Un fichier infecté (EICAR) est mis en quarantaine : la publication est refusée, rien n'est servi.
  const bad = await editor.page.request.post('/api/documentation/texts', {
    headers: { 'X-CSRF-Token': eCsrf },
    data: { title: `Texte infecté ${stamp}`, kind: 'other', summary: 'Fichier de test antivirus.' },
  });
  const badId = (await bad.json()).id as string;
  expect((await upload(badId, `virus-${stamp}.txt`, Buffer.from(EICAR))).status()).toBe(201);
  await expect.poll(() => scanOf(badId), { timeout: 150_000, intervals: [2_000] }).toBe('infected');
  expect(
    (
      await editor.page.request.post(`/api/documentation/texts/${badId}/publish`, {
        headers: { 'X-CSRF-Token': eCsrf },
        data: {},
      })
    ).status(),
  ).toBe(409);
  expect((await editor.page.request.get(`/api/documentation/texts/${badId}/file`)).status()).toBe(
    404,
  );
  expect((await reader.page.request.get(`/api/documentation/texts/${badId}`)).status()).toBe(404);

  // 6. Le journal d'audit a tout consigné.
  const audit = await (await page.request.get('/api/admin/audit?pageSize=100')).json();
  const actions = (audit.items as { action: string; objectId?: string }[])
    .filter((e) => [textId, nextId].includes(e.objectId ?? ''))
    .map((e) => e.action);
  expect(actions).toEqual(
    expect.arrayContaining([
      'documentation.created',
      'documentation.file_added',
      'documentation.published',
      'documentation.file_downloaded',
    ]),
  );
  await Promise.all([editor, reader].map((x) => x.context.close()));
});

test('statistiques — un agent désigné publie avec un fichier analysé ; un visiteur le télécharge', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
  const stamp = Date.now();
  const first = `Statisticien${stamp % 100000}`;
  const statistician = await openSession(page, browser, { roles: ['agent'], first });
  const title = `Trafic routier ${stamp}`;

  // 1. Avant désignation, l'agent n'a aucun accès à la gestion.
  await statistician.page.goto('/statistiques');
  await expect(statistician.page.getByRole('heading', { level: 1 })).toHaveText('Statistiques');
  await expect(statistician.page.getByRole('link', { name: 'Nouvelle publication' })).toHaveCount(
    0,
  );

  // 2. L'administrateur le désigne depuis l'onglet.
  await page.goto('/statistiques/responsables');
  await page.getByLabel('Nom ou matricule').fill(first);
  await page.getByRole('button', { name: 'Chercher' }).click();
  await page.getByRole('button', { name: new RegExp(`^Désigner : ${first}`) }).click();
  await expect(page.getByText('est désormais responsable des statistiques.')).toBeVisible();

  // 3. Il publie avec un vrai fichier, après l'analyse du vrai ClamAV.
  const own = statistician.page;
  await own.goto('/statistiques/nouvelle');
  await own.getByLabel('Titre').fill(title);
  await own.getByLabel('Année de référence').fill('2025');
  await own.getByLabel('Résumé').fill('Comptages du réseau routier classé.');
  await own.getByLabel('Fichier', { exact: true }).setInputFiles({
    name: `trafic-${stamp}.pdf`,
    mimeType: 'application/pdf',
    buffer: PDF,
  });
  await own.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(own.getByRole('heading', { level: 1 })).toHaveText(title);
  const publicationId = own.url().split('/').pop()!;
  await expect(async () => {
    await own.reload();
    await expect(own.getByText(/— Analysé/)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 150_000, intervals: [3_000] });
  await own.getByRole('button', { name: 'Publier' }).click();
  await expect(own.getByText('Publication mise en ligne.')).toBeVisible();

  // 4. Un visiteur la trouve et télécharge le fichier.
  const anonymous = await browser.newContext({ baseURL: process.env.FULLSTACK_URL });
  const visitor = await anonymous.newPage();
  await visitor.goto(`/statistiques/${publicationId}`);
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(visitor.getByRole('heading', { name: 'Gestion' })).toHaveCount(0);
  const dl = await visitor.request.get(`/api/statistics/publications/${publicationId}/file`);
  expect(dl.status()).toBe(200);
  expect(Buffer.from(await dl.body()).equals(PDF)).toBe(true);
  await Promise.all([anonymous.close(), statistician.context.close()]);
});

test('support — une demande suit son cycle ; un agent ne voit pas celle d’un autre ; un fichier infecté est mis en quarantaine', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
  const requester = await openSession(page, browser, { roles: ['agent'], first: 'Demandeur' });
  const stranger = await openSession(page, browser, { roles: ['agent'], first: 'Etranger' });
  const tech = await openSession(page, browser, {
    roles: ['agent', 'editor'],
    first: 'Technicien',
  });
  const csrf = async (p: typeof page) =>
    (await (await p.request.get('/api/auth/me')).json()).csrfToken;
  const stamp = Date.now();
  const title = `Imprimante du couloir ${stamp}`;

  // 1. Le demandeur crée la demande par le formulaire.
  await requester.page.goto('/support/nouvelle');
  await requester.page.getByLabel('Objet').fill(title);
  await requester.page.getByLabel('Urgence').selectOption('high');
  await requester.page.getByLabel('Description').fill('Elle ne répond plus depuis ce matin.');
  await requester.page.getByRole('button', { name: 'Envoyer la demande' }).click();
  await expect(requester.page.getByRole('heading', { level: 1 })).toContainText(title);
  const ticketId = requester.page.url().split('/').pop()!;

  // 2. Un autre agent ne la voit nulle part ; le technicien, si.
  expect((await stranger.page.request.get(`/api/support/tickets/${ticketId}`)).status()).toBe(404);
  await stranger.page.goto('/support');
  await expect(stranger.page.getByText(title)).toHaveCount(0);
  expect((await stranger.page.request.get('/api/support/tickets?scope=all')).status()).toBe(403);
  await expect(async () => {
    await tech.page.reload();
    await expect(tech.page.getByRole('button', { name: /Notifications, \d+ non lue/ })).toBeVisible(
      {
        timeout: 2_000,
      },
    );
  }).toPass({ timeout: 30_000 });
  await tech.page.goto('/support/toutes?attribution=none');
  await tech.page.getByRole('link', { name: new RegExp(title) }).click();
  await expect(tech.page.getByRole('heading', { name: 'Traitement' })).toBeVisible();

  // 3. Le technicien se l'attribue, écrit une note interne puis répond.
  await tech.page.getByRole('button', { name: 'Me l’attribuer' }).click();
  await expect(tech.page.getByText('Attribution enregistrée.')).toBeVisible();
  await tech.page.getByLabel('Votre message').fill('Note : bac de toner à remplacer.');
  await tech.page.getByLabel('Note interne (invisible du demandeur)').check();
  await tech.page.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(tech.page.getByText('Message envoyé.')).toBeVisible();
  await tech.page.getByLabel('Votre message').fill('Nous passons au bureau cet après-midi.');
  await tech.page.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(tech.page.getByText('Nous passons au bureau cet après-midi.')).toBeVisible();

  // 4. Le demandeur voit la réponse, pas la note interne, et reçoit une notification.
  await requester.page.reload();
  await expect(requester.page.getByText('Nous passons au bureau cet après-midi.')).toBeVisible();
  await expect(requester.page.getByText('bac de toner')).toHaveCount(0);
  await expect(requester.page.getByRole('heading', { name: 'Traitement' })).toHaveCount(0);
  await expect(
    requester.page.getByRole('button', { name: /Notifications, \d+ non lue/ }),
  ).toBeVisible();

  // 5. Le vrai ClamAV met un fichier de test infecté en quarantaine ; le fichier sain est servi.
  const rCsrf = await csrf(requester.page);
  const upload = (name: string, buffer: Buffer) =>
    requester.page.request.post(`/api/support/tickets/${ticketId}/attachments`, {
      headers: { 'X-CSRF-Token': rCsrf },
      multipart: { file: { name, mimeType: 'application/octet-stream', buffer } },
    });
  const infected = await upload(`virus-${stamp}.txt`, Buffer.from(EICAR));
  const clean = await upload(`capture-${stamp}.pdf`, PDF);
  expect(infected.status()).toBe(201);
  expect(clean.status()).toBe(201);
  const infectedId = (await infected.json()).id as string;
  const cleanId = (await clean.json()).id as string;
  const statusOf = async (attachmentId: string) =>
    (
      (await (await requester.page.request.get(`/api/support/tickets/${ticketId}`)).json())
        .attachments as { id: string; scanStatus: string }[]
    ).find((a) => a.id === attachmentId)?.scanStatus;
  await expect
    .poll(() => statusOf(infectedId), { timeout: 150_000, intervals: [2_000] })
    .toBe('infected');
  await expect.poll(() => statusOf(cleanId), { timeout: 60_000, intervals: [2_000] }).toBe('clean');
  for (const who of [requester, tech]) {
    expect(
      (
        await who.page.request.get(`/api/support/tickets/${ticketId}/attachments/${infectedId}`)
      ).status(),
    ).toBe(404);
  }
  expect(
    (
      await tech.page.request.get(`/api/support/tickets/${ticketId}/attachments/${cleanId}`)
    ).status(),
  ).toBe(200);

  // 6. Le technicien résout, le demandeur ferme ; la demande est fermée.
  await tech.page.reload();
  await tech.page.getByLabel('Changer le statut').selectOption('resolved');
  await tech.page.getByRole('button', { name: 'Appliquer le statut' }).click();
  await expect(tech.page.getByText('Statut mis à jour.')).toBeVisible();
  await requester.page.reload();
  await requester.page.getByRole('button', { name: 'Fermer ma demande' }).click();
  await expect(requester.page.getByText('Demande fermée.')).toBeVisible();
  const final = await (await requester.page.request.get(`/api/support/tickets/${ticketId}`)).json();
  expect(final.status).toBe('closed');

  // 7. Le journal d'audit a tout consigné.
  const audit = await (await page.request.get('/api/admin/audit?pageSize=100')).json();
  const actions = (audit.items as { action: string; objectId?: string }[])
    .filter((e) => e.objectId === ticketId)
    .map((e) => e.action);
  expect(actions).toEqual(
    expect.arrayContaining([
      'support.created',
      'support.assigned',
      'support.replied',
      'support.status_changed',
    ]),
  );
  await Promise.all([requester, stranger, tech].map((x) => x.context.close()));
});

test('phase 6 — interface : une pièce jointe d’actualité, une version d’outil et un import CSV passent par de vrais fichiers', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
  const adminCsrf = (await (await page.request.get('/api/auth/me')).json()).csrfToken as string;
  const stamp = Date.now();

  // 1. Pièce jointe d'actualité : un éditeur joint un PDF depuis le formulaire ; l'analyse le déclare sain.
  const editor = await openSession(page, browser, { roles: ['agent', 'editor'], first: 'Joint' });
  await editor.page.getByRole('link', { name: 'Publier une actualité' }).click();
  await editor.page.getByLabel('Titre', { exact: true }).fill(`Note avec pièce jointe ${stamp}`);
  await editor.page.getByLabel('Catégorie').selectOption({ label: 'Informatique' });
  const body = editor.page.getByRole('textbox', { name: 'Texte de la publication' });
  await body.click();
  await editor.page.keyboard.type('Voir le document joint.');
  await editor.page.getByRole('button', { name: 'Enregistrer le brouillon' }).click();
  await expect(editor.page).toHaveURL(/\/actualites\/[0-9a-f-]{36}$/);
  await editor.page.getByRole('button', { name: 'Modifier', exact: true }).click();
  await expect(editor.page.getByLabel('Ajouter une pièce jointe')).toBeVisible({ timeout: 15_000 });
  await editor.page.getByLabel('Ajouter une pièce jointe').setInputFiles({
    name: `note-${stamp}.pdf`,
    mimeType: 'application/pdf',
    buffer: PDF,
  });
  await expect(editor.page.getByText(`« note-${stamp}.pdf » ajouté.`)).toBeVisible({
    timeout: 30_000,
  });
  await expect(editor.page.getByText('Analysé')).toBeVisible({ timeout: 90_000 });

  // 2. Version d'outil : l'administrateur dépose un fichier depuis la page de gestion.
  const headers = { 'X-CSRF-Token': adminCsrf };
  const { items: categories } = await (await page.request.get('/api/tools/categories')).json();
  const toolName = `Outil interface ${stamp}`;
  const created = await page.request.post('/api/tools', {
    headers,
    data: {
      name: toolName,
      abbreviation: 'OI',
      categoryId: categories[0].id,
      description: 'Outil du parcours interface.',
      platforms: ['Windows'],
    },
  });
  expect(created.status()).toBe(201);
  await page.goto('/outils/gestion');
  const article = page.getByRole('article', { name: toolName });
  await article.getByRole('button', { name: 'Versions', exact: true }).click();
  await article.getByLabel('Numéro de version').fill('2.0.1');
  const exe = Buffer.alloc(2048);
  exe.write('MZ');
  exe.writeUInt32LE(0x80, 0x3c);
  exe.write('PE\0\0', 0x80, 'latin1');
  exe.write(`interface-${stamp}`, 0x200, 'latin1');
  await article.getByLabel('Fichier', { exact: true }).setInputFiles({
    name: 'setup.exe',
    mimeType: 'application/octet-stream',
    buffer: exe,
  });
  await article.getByRole('button', { name: 'Déposer une version' }).click();
  await expect(article.getByText('Version 2.0.1 déposée')).toBeVisible({ timeout: 30_000 });
  await expect(article.getByText(createHash('sha256').update(exe).digest('hex'))).toBeVisible();

  // 3. Import CSV : un vrai fichier, vérifié puis créé ; les comptes importés existent.
  const csv =
    'matricule;prenom;nom;courriel;direction;roles\r\n' +
    `I-${stamp};Ines;IMPORT;ines.${stamp}@example.test;;agent\r\n` +
    `J-${stamp};Jean;IMPORT;jean.${stamp}@example.test;;agent\r\n`;
  await page.goto('/admin/utilisateurs/import');
  await page.getByLabel('Fichier CSV').setInputFiles({
    name: 'agents.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv, 'utf8'),
  });
  await page.getByRole('button', { name: 'Vérifier le fichier' }).click();
  await expect(page.getByText('Fichier valide : 2 comptes à créer')).toBeVisible();
  await page.getByRole('button', { name: 'Créer 2 comptes' }).click();
  await expect(page.getByRole('heading', { name: '2 comptes créés' })).toBeVisible();
  const users = await (await page.request.get(`/api/admin/users?q=IMPORT`)).json();
  const emails = JSON.stringify(users);
  expect(emails).toContain(`ines.${stamp}@example.test`);
  expect(emails).toContain(`jean.${stamp}@example.test`);

  await editor.context.close();
});

test('salles — un gestionnaire crée une salle ; un agent réserve ; un autre ne voit que « Occupée » et ne peut pas doubler le créneau', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
  const booker = await openSession(page, browser, { roles: ['agent'], first: 'Reservant' });
  const rival = await openSession(page, browser, { roles: ['agent'], first: 'Rival' });
  const csrf = async (p: typeof page) =>
    (await (await p.request.get('/api/auth/me')).json()).csrfToken;
  const stamp = Date.now();
  const roomName = `Salle ${stamp}`;
  const day = new Date(Date.now() + 14 * 86_400_000);
  while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
  const date = day.toISOString().slice(0, 10);

  // 1. L'administrateur (gestionnaire) crée la salle par l'interface.
  await page.goto('/salles/gestion');
  await page.getByLabel('Nom de la salle').fill(roomName);
  await page.getByLabel('Bâtiment').fill('Bâtiment A');
  await page.getByLabel('Capacité').fill('8');
  await page.getByRole('button', { name: 'Ajouter la salle' }).click();
  await expect(page.getByRole('article', { name: roomName })).toBeVisible();

  // 2. Un agent réserve le créneau de 10 h à 11 h par le formulaire.
  await booker.page.goto(`/salles/reserver?date=${date}&start=10:00`);
  await booker.page
    .getByLabel('Salle', { exact: true })
    .selectOption({ label: `${roomName} — Bâtiment A (8 places)` });
  await booker.page.getByLabel('Objet de la réunion').fill('Comité confidentiel');
  await booker.page.getByLabel('Nombre de participants').fill('4');
  await booker.page.getByRole('button', { name: 'Réserver' }).click();
  await expect(
    booker.page.getByRole('heading', { level: 1, name: 'Mes réservations' }),
  ).toBeVisible();
  await expect(booker.page.getByRole('article', { name: 'Comité confidentiel' })).toBeVisible();

  // 3. Un autre agent voit « Occupée », jamais l'objet ; la base refuse le même créneau.
  await rival.page.goto(`/salles?date=${date}`);
  await rival.page.getByLabel('Jour', { exact: true }).fill(date);
  const row = rival.page.getByRole('row', { name: /^10:00/ });
  await expect(row.getByText('Occupée').first()).toBeVisible();
  await expect(rival.page.getByText('Comité confidentiel')).toHaveCount(0);
  const rooms = await (await rival.page.request.get('/api/rooms')).json();
  const roomId = rooms.items.find((r: { name: string }) => r.name === roomName).id;
  const clash = await rival.page.request.post('/api/rooms/bookings', {
    data: {
      roomId,
      title: 'Je prends la salle',
      startsAt: `${date}T10:30:00.000Z`,
      endsAt: `${date}T11:30:00.000Z`,
      attendees: 2,
    },
    headers: { 'X-CSRF-Token': await csrf(rival.page) },
  });
  expect(clash.status()).toBe(409);
  const next = await rival.page.request.post('/api/rooms/bookings', {
    data: {
      roomId,
      title: 'Créneau suivant',
      startsAt: `${date}T11:00:00.000Z`,
      endsAt: `${date}T12:00:00.000Z`,
      attendees: 2,
    },
    headers: { 'X-CSRF-Token': await csrf(rival.page) },
  });
  expect(next.status()).toBe(201);

  await booker.context.close();
  await rival.context.close();
});

test('formations — le responsable publie une formation et une session ; deux agents s’inscrivent ; la liste d’attente avance à la désinscription', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Bonjour, /);
  const first = await openSession(page, browser, { roles: ['agent'], first: 'Premier' });
  const second = await openSession(page, browser, { roles: ['agent'], first: 'Second' });
  const stamp = Date.now();
  const title = `Excel avancé ${stamp}`;
  const day = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  const deadline = new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 16);

  // 1. L'administrateur (responsable) crée la formation puis une session d'une place, par l'interface.
  await page.goto('/formations/nouvelle');
  await page.getByLabel('Titre').fill(title);
  await page.getByLabel('Description').fill('Tableaux croisés dynamiques et formules.');
  await page.getByLabel('Thème').fill('Bureautique');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  const form = page.getByRole('form', { name: 'Ajouter une session' });
  await form.getByLabel('Début (heure de Dakar)').fill(`${day}T09:00`);
  await form.getByLabel('Fin').fill(`${day}T17:00`);
  await form.getByLabel('Date limite d’inscription').fill(deadline);
  await form.getByLabel('Capacité').fill('1');
  await form.getByRole('button', { name: 'Ajouter une session' }).click();
  await expect(page.getByText('0 / 1 places')).toBeVisible();

  // 2. Le premier agent trouve la formation au catalogue et s'inscrit ; le second va en liste d'attente.
  await first.page.goto('/formations?q=' + encodeURIComponent(title));
  await first.page.getByRole('link', { name: title }).click();
  await first.page.getByRole('button', { name: /S’inscrire à la session/ }).click();
  await expect(first.page.getByText('Vous êtes inscrit')).toBeVisible();
  await second.page.goto('/formations?q=' + encodeURIComponent(title));
  await second.page.getByRole('link', { name: title }).click();
  await second.page.getByRole('button', { name: /Rejoindre la liste d’attente/ }).click();
  await expect(second.page.getByText('Liste d’attente : position 1')).toBeVisible();

  // 3. Le premier se désinscrit : le second obtient la place, et en est notifié.
  await first.page.getByRole('button', { name: /Se désinscrire/ }).click();
  await second.page.reload();
  await expect(second.page.getByText('Vous êtes inscrit')).toBeVisible();
  const notes = await (await second.page.request.get('/api/notifications')).json();
  expect(JSON.stringify(notes)).toContain('Une place s’est libérée');

  // 4. Le responsable voit l'inscrit et peut exporter la liste.
  await page.reload();
  await page.getByRole('link', { name: /Voir les inscrits de la session/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Inscrits' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Second/ })).toBeVisible();
  const csv = await page.request.get(
    page
      .url()
      .replace(/.*\/sessions\//, '/api/training/sessions/')
      .replace('/inscrits', '/export'),
  );
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain('Second');

  await first.context.close();
  await second.context.close();
});

test('la déconnexion ferme la session côté serveur', async ({ page }) => {
  await page.goto('/connexion');
  await signIn(page, FINAL);
  await page.getByRole('button', { name: /Administrateur · DSSI/ }).click();
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  // Lecture libre (AD-11) : on reste sur l'accueil, en visiteur ; la session, elle, est fermée côté serveur.
  await expect(page.getByRole('link', { name: 'Se connecter' })).toBeVisible();
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
  expect((await page.request.get('/api/admin/modules')).status()).toBe(401);
});
