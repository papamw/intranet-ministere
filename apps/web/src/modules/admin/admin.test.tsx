import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../../core/api/client';
import { MenuContext } from '../../core/nav/MenuContext';
import { mockApi, type MockHandler } from '../../test/mockApi';
import AdminPage from './page';

const ok =
  (body: unknown): MockHandler =>
  () => ({ body });

const mod = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  description: `Description de ${name}.`,
  version: '0.1.0',
  row: 'main',
  order: 10,
  route: `/${id}`,
  enabled: true,
  installed: true,
  core: false,
  comingSoon: false,
  audience: [],
  ...extra,
});
const MODULES = {
  items: [
    mod('home', 'Accueil', { core: true }),
    mod('tools', 'Outils informatiques'),
    mod('rooms', 'Réservation de salles', {
      enabled: false,
      comingSoon: true,
      row: 'complementary',
      audience: ['editor', 'admin'],
    }),
  ],
};
const ROLES = {
  items: [
    {
      code: 'agent',
      name: 'Agent',
      description: 'Consulte et télécharge.',
      users: 12,
      permissions: [],
    },
    {
      code: 'contributor',
      name: 'Contributeur de direction',
      description: 'Dépose des documents.',
      users: 2,
      permissions: [],
    },
    {
      code: 'editor',
      name: 'Éditeur',
      description: 'Publie les actualités.',
      users: 3,
      permissions: ['news.publish'],
    },
    {
      code: 'admin',
      name: 'Administrateur',
      description: 'Gère le noyau.',
      users: 1,
      permissions: ['core.audit.read', 'core.users.manage'],
    },
  ],
};
const PERMISSIONS = {
  items: [
    { permission: 'core.audit.read', module: 'core' },
    { permission: 'core.users.manage', module: 'core' },
    { permission: 'documents.upload', module: 'documents' },
    { permission: 'news.publish', module: 'news' },
  ],
};
const DEPARTMENTS = {
  items: [
    { id: 'd-1', code: 'DR', name: 'Direction des routes' },
    { id: 'd-2', code: 'DSSI', name: 'DSSI' },
  ],
};
const user = (extra: Record<string, unknown> = {}) => ({
  id: 'u-1',
  employeeNumber: 'M-001',
  firstName: 'Awa',
  lastName: 'Diop',
  email: 'awa@example.test',
  active: true,
  mustChangePassword: false,
  lockedUntil: null,
  lastLoginAt: null,
  department: DEPARTMENTS.items[0],
  roles: ['agent'],
  ...extra,
});

function renderAdmin(path = '/admin') {
  const reload = vi.fn();
  render(
    <MemoryRouter initialEntries={[path]}>
      <MenuContext.Provider value={{ reload }}>
        <Routes>
          <Route path="/admin/*" element={<AdminPage />} />
        </Routes>
      </MenuContext.Provider>
    </MemoryRouter>,
  );
  return { reload };
}

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(undefined);
});

describe('Administration — modules (EF-60, EF-61)', () => {
  const base = { 'GET /admin/modules': ok(MODULES), 'GET /admin/roles': ok(ROLES) };

  it('reprend la maquette : architecture, modules installés avec version, « Visible par », rôles et accès', async () => {
    mockApi(base);
    renderAdmin();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Administration des modules' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Activez, configurez et ouvrez chaque module aux rôles concernés.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Architecture de la plateforme' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Noyau commun')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Outils informatiques' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('v0.1.0').length).toBeGreaterThan(1);
    expect(screen.getAllByText(/Visible par : tous les agents/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Visible par : Éditeur, Administrateur/)).toBeInTheDocument();
    expect(await screen.findByText('Gère le noyau.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Gérer les rôles' })).toHaveAttribute(
      'href',
      '/admin/roles',
    );
  });

  it('verrouille les modules du noyau et les emplacements « bientôt disponible », en disant pourquoi', async () => {
    mockApi(base);
    renderAdmin();
    const home = (await screen.findByRole('heading', { level: 3, name: 'Accueil' })).closest(
      'article',
    )!;
    const toggle = within(home).getByRole('checkbox', { name: 'Activé' });
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAccessibleDescription('Module du noyau : toujours activé.');
    const rooms = screen
      .getByRole('heading', { level: 3, name: 'Réservation de salles' })
      .closest('article')!;
    expect(within(rooms).getByRole('checkbox', { name: 'Activé' })).toBeDisabled();
    expect(within(rooms).getByText(/Bientôt disponible/)).toBeInTheDocument();
  });

  it('désactive un module : appel PATCH, message annoncé, et rechargement du menu sans recharger la page', async () => {
    const calls = mockApi({
      ...base,
      'PATCH /admin/modules/tools': () => ({
        body: mod('tools', 'Outils informatiques', { enabled: false }),
      }),
    });
    const user = userEvent.setup();
    const { reload } = renderAdmin();
    const card = (
      await screen.findByRole('heading', { level: 3, name: 'Outils informatiques' })
    ).closest('article')!;
    await user.click(within(card).getByRole('checkbox', { name: 'Activé' }));
    expect(await screen.findByRole('status', { name: '' })).toBeDefined();
    await waitFor(() =>
      expect(screen.getByText('Module « Outils informatiques » désactivé.')).toBeInTheDocument(),
    );
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ enabled: false });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(within(card).getByRole('checkbox', { name: 'Activé' })).not.toBeChecked();
    expect(screen.getByText(/Outils informatiques \(inactif\)/)).toBeInTheDocument();
  });

  it('affiche l’erreur du serveur sans changer l’état', async () => {
    mockApi({
      ...base,
      'PATCH /admin/modules/tools': () => ({
        status: 409,
        body: { message: 'Un module du noyau ne peut pas être désactivé.' },
      }),
    });
    const user = userEvent.setup();
    const { reload } = renderAdmin();
    const card = (
      await screen.findByRole('heading', { level: 3, name: 'Outils informatiques' })
    ).closest('article')!;
    await user.click(within(card).getByRole('checkbox', { name: 'Activé' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Un module du noyau ne peut pas être désactivé.',
    );
    expect(reload).not.toHaveBeenCalled();
  });

  it('configure les rôles destinataires d’un module', async () => {
    const calls = mockApi({
      ...base,
      'PATCH /admin/modules/tools': (req) => ({
        body: mod('tools', 'Outils informatiques', { audience: req.body!.audience }),
      }),
    });
    const user = userEvent.setup();
    renderAdmin();
    await user.click(
      await screen.findByRole('button', { name: 'Configurer Outils informatiques' }),
    );
    const group = screen.getByRole('group', { name: /Rôles destinataires — Outils informatiques/ });
    await user.click(within(group).getByRole('checkbox', { name: 'Éditeur' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ audience: ['editor'] }),
    );
    const tools = screen
      .getByRole('heading', { level: 3, name: 'Outils informatiques' })
      .closest('article')!;
    expect(await within(tools).findByText(/Visible par : Éditeur/)).toBeInTheDocument();
  });

  it('explique comment ajouter un module (par le code, sans toucher au noyau)', async () => {
    mockApi(base);
    const user = userEvent.setup();
    renderAdmin();
    await user.click(await screen.findByRole('button', { name: 'Ajouter un module' }));
    expect(screen.getByText(/npm run new:module/)).toBeInTheDocument();
  });

  it('propose de réessayer quand le chargement échoue', async () => {
    let n = 0;
    mockApi({
      'GET /admin/modules': () => (++n === 1 ? { status: 500, body: {} } : { body: MODULES }),
      'GET /admin/roles': ok(ROLES),
    });
    const user = userEvent.setup();
    renderAdmin();
    expect(await screen.findByText('Les données n’ont pas pu être chargées.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Outils informatiques' }),
    ).toBeInTheDocument();
  });
});

describe('Administration — utilisateurs (EF-62)', () => {
  const list = (items: unknown[], total = items.length) => ({
    items,
    total,
    page: 1,
    pageSize: 25,
  });
  const base = { 'GET /admin/roles': ok(ROLES), 'GET /admin/departments': ok(DEPARTMENTS) };

  it('liste les utilisateurs dans un tableau accessible, avec l’état écrit en toutes lettres', async () => {
    mockApi({
      ...base,
      'GET /admin/users': ok(
        list([
          user(),
          user({
            id: 'u-2',
            employeeNumber: 'M-002',
            firstName: 'Moussa',
            lastName: 'Fall',
            active: false,
            roles: ['editor', 'agent'],
          }),
          user({
            id: 'u-3',
            employeeNumber: 'M-003',
            firstName: 'Fatou',
            lastName: 'Ndiaye',
            mustChangePassword: true,
          }),
          user({
            id: 'u-4',
            employeeNumber: 'M-004',
            firstName: 'Ibra',
            lastName: 'Sow',
            lockedUntil: new Date(Date.now() + 600_000).toISOString(),
          }),
        ]),
      ),
    });
    renderAdmin('/admin/utilisateurs');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Utilisateurs' }),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Liste des utilisateurs' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(4);
    expect(within(rows[0]!).getByText('Actif')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Désactivé')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Éditeur, Agent')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Mot de passe provisoire')).toBeInTheDocument();
    expect(within(rows[3]!).getByText('Bloqué temporairement')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modifier Awa Diop' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: '' })).toBeDefined();
  });

  it('cherche et filtre côté serveur (recherche différée), et revient à la première page', async () => {
    const calls = mockApi({ ...base, 'GET /admin/users': ok(list([user()], 60)) });
    const u = userEvent.setup();
    renderAdmin('/admin/utilisateurs');
    await screen.findByRole('table');
    await u.type(screen.getByLabelText('Rechercher (matricule, nom, courriel)'), 'diop');
    await u.selectOptions(screen.getByLabelText('Rôle'), 'editor');
    await u.selectOptions(screen.getByLabelText('État'), 'false');
    await waitFor(() => {
      const last = calls.filter((c) => c.path === '/admin/users').at(-1)!;
      expect(Object.fromEntries(last.query)).toEqual({
        page: '1',
        pageSize: '25',
        query: 'diop',
        role: 'editor',
        active: 'false',
      });
    });
  });

  it('pagine par 25 et indique l’effectif', async () => {
    const calls = mockApi({ ...base, 'GET /admin/users': ok(list([user()], 60)) });
    const u = userEvent.setup();
    renderAdmin('/admin/utilisateurs');
    expect(await screen.findByText('Page 1 sur 3 · 60 résultats')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Précédent' })).toBeDisabled();
    await u.click(screen.getByRole('button', { name: 'Suivant' }));
    await waitFor(() =>
      expect(
        calls
          .filter((c) => c.path === '/admin/users')
          .at(-1)!
          .query.get('page'),
      ).toBe('2'),
    );
  });

  it('crée un utilisateur et affiche son mot de passe provisoire une seule fois', async () => {
    const calls = mockApi({
      ...base,
      'GET /admin/users': ok(list([])),
      'POST /admin/users': () => ({
        status: 201,
        body: { user: user(), provisionalPassword: 'Xk3-provisoire-9AbC' },
      }),
    });
    const u = userEvent.setup();
    renderAdmin('/admin/utilisateurs');
    await u.click(await screen.findByRole('button', { name: 'Nouvel utilisateur' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Nouvel utilisateur' })).toHaveFocus();

    await u.click(screen.getByRole('button', { name: 'Créer le compte' }));
    expect(screen.getAllByText('Champ requis').length).toBeGreaterThanOrEqual(4);

    await u.type(screen.getByLabelText('Matricule'), 'M-777');
    await u.type(screen.getByLabelText('Prénom'), 'Awa');
    await u.type(screen.getByLabelText('Nom'), 'Diop');
    await u.type(screen.getByLabelText('Courriel'), 'awa.diop@example.test');
    await u.selectOptions(screen.getByLabelText('Direction'), 'd-2');
    await u.click(screen.getByRole('checkbox', { name: 'Éditeur' }));
    await u.click(screen.getByRole('button', { name: 'Créer le compte' }));

    expect(await screen.findByText('Xk3-provisoire-9AbC')).toBeInTheDocument();
    expect(screen.getByText(/Il ne sera plus affiché/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      employeeNumber: 'M-777',
      firstName: 'Awa',
      lastName: 'Diop',
      email: 'awa.diop@example.test',
      departmentId: 'd-2',
      roles: ['agent', 'editor'],
    });
    await u.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByText('Xk3-provisoire-9AbC')).not.toBeInTheDocument();
  });

  it('montre les erreurs du serveur champ par champ (doublon, validation)', async () => {
    mockApi({
      ...base,
      'GET /admin/users': ok(list([])),
      'POST /admin/users': () => ({
        status: 400,
        body: {
          message: 'Données invalides',
          errors: [{ field: 'email', message: 'Courriel invalide' }],
        },
      }),
    });
    const u = userEvent.setup();
    renderAdmin('/admin/utilisateurs');
    await u.click(await screen.findByRole('button', { name: 'Nouvel utilisateur' }));
    await u.type(screen.getByLabelText('Matricule'), 'M-1');
    await u.type(screen.getByLabelText('Prénom'), 'A');
    await u.type(screen.getByLabelText('Nom'), 'B');
    await u.type(screen.getByLabelText('Courriel'), 'x');
    await u.click(screen.getByRole('button', { name: 'Créer le compte' }));
    const field = await screen.findByLabelText('Courriel');
    await waitFor(() => expect(field).toHaveAttribute('aria-invalid', 'true'));
    expect(field).toHaveAccessibleDescription('Courriel invalide');
  });

  it('modifie un utilisateur : seuls les champs de l’API sont envoyés, la désactivation est une case à cocher', async () => {
    const calls = mockApi({
      ...base,
      'GET /admin/users': ok(list([user()])),
      'PATCH /admin/users/u-1': () => ({ body: user({ active: false }) }),
    });
    const u = userEvent.setup();
    renderAdmin('/admin/utilisateurs');
    await u.click(await screen.findByRole('button', { name: 'Modifier Awa Diop' }));
    expect(
      screen.getByRole('heading', { level: 2, name: 'Modifier l’utilisateur — Awa Diop' }),
    ).toHaveFocus();
    const panel = screen.getByRole('region', { name: /Modifier l’utilisateur/ });
    expect(within(panel).getByText('M-001')).toBeInTheDocument();
    await u.click(screen.getByRole('checkbox', { name: 'Compte actif' }));
    await u.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Utilisateur enregistré.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({
      firstName: 'Awa',
      lastName: 'Diop',
      email: 'awa@example.test',
      departmentId: 'd-1',
      roles: ['agent'],
      active: false,
    });
  });

  it('affiche le refus du serveur (auto-verrouillage)', async () => {
    mockApi({
      ...base,
      'GET /admin/users': ok(list([user({ roles: ['admin'] })])),
      'PATCH /admin/users/u-1': () => ({
        status: 409,
        body: {
          message:
            'Vous ne pouvez pas retirer vos propres droits d’administrateur ni désactiver votre compte.',
        },
      }),
    });
    const u = userEvent.setup();
    renderAdmin('/admin/utilisateurs');
    await u.click(await screen.findByRole('button', { name: 'Modifier Awa Diop' }));
    await u.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Vous ne pouvez pas retirer vos propres droits',
    );
  });

  it('réinitialise le mot de passe en deux temps et affiche le nouveau mot de passe provisoire', async () => {
    const calls = mockApi({
      ...base,
      'GET /admin/users': ok(list([user()])),
      'POST /admin/users/u-1/reset-password': () => ({
        body: { provisionalPassword: 'Nouveau-provisoire-77' },
      }),
    });
    const u = userEvent.setup();
    renderAdmin('/admin/utilisateurs');
    await u.click(await screen.findByRole('button', { name: 'Modifier Awa Diop' }));
    await u.click(screen.getByRole('button', { name: 'Réinitialiser le mot de passe' }));
    expect(calls.some((c) => c.method === 'POST')).toBe(false); // rien n'est fait avant la confirmation
    expect(screen.getByText(/sessions de l’agent seront fermées/)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Confirmer la réinitialisation' }));
    expect(await screen.findByText('Nouveau-provisoire-77')).toBeInTheDocument();
  });

  it('débloque un compte bloqué, et n’affiche le bouton que dans ce cas', async () => {
    const locked = user({ lockedUntil: new Date(Date.now() + 600_000).toISOString() });
    const calls = mockApi({
      ...base,
      'GET /admin/users': ok(list([locked])),
      'PATCH /admin/users/u-1': () => ({ body: user() }),
    });
    const u = userEvent.setup();
    renderAdmin('/admin/utilisateurs');
    await u.click(await screen.findByRole('button', { name: 'Modifier Awa Diop' }));
    await u.click(screen.getByRole('button', { name: 'Débloquer le compte' }));
    expect(await screen.findByText('Compte débloqué.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ unlock: true });
  });
});

describe('Administration — rôles (EF-63)', () => {
  const base = { 'GET /admin/roles': ok(ROLES), 'GET /admin/permissions': ok(PERMISSIONS) };

  it('liste les quatre rôles dans l’ordre, avec les permissions groupées par module', async () => {
    mockApi(base);
    renderAdmin('/admin/roles');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Rôles et accès' }),
    ).toBeInTheDocument();
    const headings = (await screen.findAllByRole('heading', { level: 2 })).map(
      (h) => h.textContent,
    );
    expect(headings).toEqual(['Agent', 'Contributeur de direction', 'Éditeur', 'Administrateur']);
    const editor = screen.getByRole('region', { name: 'Éditeur' });
    expect(within(editor).getByRole('group', { name: 'Permissions — Noyau' })).toBeInTheDocument();
    expect(within(editor).getByRole('group', { name: 'Permissions — news' })).toBeInTheDocument();
    expect(within(editor).getByRole('checkbox', { name: 'news.publish' })).toBeChecked();
    expect(within(editor).getByRole('checkbox', { name: 'documents.upload' })).not.toBeChecked();
    expect(within(editor).getByText('3 utilisateurs')).toBeInTheDocument();
  });

  it('l’administrateur garde les permissions du noyau (cases verrouillées)', async () => {
    mockApi(base);
    renderAdmin('/admin/roles');
    const admin = await screen.findByRole('region', { name: 'Administrateur' });
    expect(within(admin).getByRole('checkbox', { name: 'core.audit.read' })).toBeDisabled();
    expect(
      within(admin).getByText(/conserve toujours les permissions du noyau/),
    ).toBeInTheDocument();
    expect(within(admin).getByRole('checkbox', { name: 'news.publish' })).not.toBeDisabled();
  });

  it('enregistre les permissions d’un rôle ; le bouton n’est actif qu’après une modification', async () => {
    const calls = mockApi({
      ...base,
      'PUT /admin/roles/editor/permissions': (req) => ({
        body: { code: 'editor', permissions: req.body!.permissions },
      }),
    });
    const u = userEvent.setup();
    renderAdmin('/admin/roles');
    const editor = await screen.findByRole('region', { name: 'Éditeur' });
    const save = within(editor).getByRole('button', { name: 'Enregistrer — Éditeur' });
    expect(save).toBeDisabled();
    await u.click(within(editor).getByRole('checkbox', { name: 'documents.upload' }));
    expect(save).toBeEnabled();
    await u.click(save);
    expect(
      await screen.findByText('Permissions du rôle « Éditeur » enregistrées.'),
    ).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({
      permissions: ['news.publish', 'documents.upload'],
    });
    expect(save).toBeDisabled();
  });
});

describe('Administration — journal d’audit (EF-06)', () => {
  const entry = (extra: Record<string, unknown> = {}) => ({
    id: 'a-1',
    occurredAt: '2026-11-05T09:30:15.000Z',
    action: 'user.created',
    objectType: 'user',
    objectId: 'abcdef12-0000-0000-0000-000000000000',
    ipAddress: '10.0.0.5',
    details: { roles: ['agent'] },
    user: { id: 'u-1', employeeNumber: 'A-001', firstName: 'Awa', lastName: 'Diop' },
    ...extra,
  });
  const page = (items: unknown[], total = items.length) => ({
    items,
    total,
    page: 1,
    pageSize: 25,
  });
  const base = { 'GET /admin/audit/actions': ok({ items: ['auth.login', 'user.created'] }) };

  it('affiche les entrées en français, date jj/mm/aaaa à l’heure de Dakar, auteur et détails', async () => {
    mockApi({
      ...base,
      'GET /admin/audit': ok(
        page([
          entry(),
          entry({
            id: 'a-2',
            action: 'auth.login_failed',
            user: null,
            details: null,
            objectType: null,
            objectId: null,
            ipAddress: null,
          }),
        ]),
      ),
    });
    renderAdmin('/admin/journal');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Journal d’audit' }),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Entrées du journal d’audit' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByText('05/11/2026 09:30:15')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Awa Diop (A-001)')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Utilisateur créé')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('user abcdef12')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Système')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Échec de connexion')).toBeInTheDocument();
  });

  it('filtre par action et par dates côté serveur', async () => {
    const calls = mockApi({ ...base, 'GET /admin/audit': ok(page([entry()])) });
    const u = userEvent.setup();
    renderAdmin('/admin/journal');
    await screen.findByRole('table');
    await u.selectOptions(await screen.findByLabelText('Action'), 'user.created');
    await u.type(screen.getByLabelText('Du'), '2026-11-01');
    await waitFor(() => {
      const last = calls.filter((c) => c.path === '/admin/audit').at(-1)!;
      expect(last.query.get('action')).toBe('user.created');
      expect(last.query.get('from')).toBe('2026-11-01T00:00:00.000Z');
    });
  });

  it('indique quand aucune entrée ne correspond', async () => {
    mockApi({ ...base, 'GET /admin/audit': ok(page([])) });
    renderAdmin('/admin/journal');
    expect(await screen.findByText('Aucune entrée ne correspond.')).toBeInTheDocument();
  });
});

describe('Administration — navigation', () => {
  it('relie les sept sections et marque la section courante', async () => {
    mockApi({ 'GET /admin/modules': ok(MODULES), 'GET /admin/roles': ok(ROLES) });
    renderAdmin();
    const nav = screen.getByRole('navigation', { name: 'Administration' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual([
      'Modules',
      'Utilisateurs',
      'Rôles et accès',
      'Journal d’audit',
      'Fichiers',
      'Paramètres',
      'Architecture',
    ]);
    expect(within(nav).getByRole('link', { name: 'Modules' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await screen.findByRole('heading', { level: 1 });
  });
});

describe('Administration — fichiers en quarantaine (EF-34)', () => {
  const infected = {
    id: 'f-1',
    name: 'virus.txt',
    size: 68,
    scanStatus: 'infected',
    scanResult: 'Eicar-Test-Signature',
    ownerModule: 'documents',
    createdAt: '2026-11-05T09:30:15.000Z',
  };
  const list = { items: [infected], total: 1, page: 1, pageSize: 25 };

  it('liste les fichiers en quarantaine avec la signature détectée', async () => {
    mockApi({ 'GET /admin/files': ok(list) });
    renderAdmin('/admin/fichiers');
    const table = await screen.findByRole('table', { name: 'Fichiers déposés' });
    expect(within(table).getByText('virus.txt')).toBeInTheDocument();
    expect(within(table).getByText('Eicar-Test-Signature')).toBeInTheDocument();
  });

  it('ne supprime qu’après confirmation', async () => {
    const calls = mockApi({
      'GET /admin/files': ok(list),
      'DELETE /admin/files/f-1': () => ({ status: 204 }),
    });
    const user = userEvent.setup();
    renderAdmin('/admin/fichiers');
    await user.click(
      await screen.findByRole('button', { name: 'Supprimer définitivement « virus.txt »' }),
    );
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    expect(screen.getByText(/Cette action est irréversible/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Oui, supprimer' }));
    expect(await screen.findByText('« virus.txt » supprimé.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE' && c.path === '/admin/files/f-1')).toBe(true);
  });
});
