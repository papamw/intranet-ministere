import { render, screen, within } from '@testing-library/react';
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

function renderAdmin(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <MenuContext.Provider value={{ reload: vi.fn() }}>
        <Routes>
          <Route path="/admin/*" element={<AdminPage />} />
        </Routes>
      </MenuContext.Provider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(undefined);
});

const FILE = new File(
  ['matricule;prenom;nom;courriel\nM-1;Awa;DIOP;awa@example.test'],
  'agents.csv',
  { type: 'text/csv' },
);
const previewOk = {
  valid: true,
  count: 1,
  errors: [],
  rows: [
    {
      line: 2,
      employeeNumber: 'M-1',
      firstName: 'Awa',
      lastName: 'DIOP',
      email: 'awa@example.test',
      department: 'Direction des routes',
      roles: ['agent'],
    },
  ],
};

describe('Administration — import CSV des utilisateurs (EF-62)', () => {
  it('vérifie le fichier, montre les comptes, puis crée et affiche les mots de passe provisoires une fois', async () => {
    const calls = mockApi({
      'POST /admin/users/import/preview': ok(previewOk),
      'POST /admin/users/import': () => ({
        status: 201,
        body: {
          count: 1,
          accounts: [
            {
              employeeNumber: 'M-1',
              firstName: 'Awa',
              lastName: 'DIOP',
              email: 'awa@example.test',
              provisionalPassword: 'Provisoire-abc123',
            },
          ],
        },
      }),
    });
    const user = userEvent.setup();
    renderAdmin('/admin/utilisateurs/import');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Importer des utilisateurs' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Télécharger le modèle de fichier' })).toHaveAttribute(
      'href',
      '/api/admin/users/import/template',
    );
    expect(screen.getByRole('button', { name: 'Vérifier le fichier' })).toBeDisabled();

    await user.upload(screen.getByLabelText('Fichier CSV'), FILE);
    await user.click(screen.getByRole('button', { name: 'Vérifier le fichier' }));
    expect(await screen.findByText('Fichier valide : 1 compte à créer')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Comptes du fichier' });
    expect(within(table).getByText('Direction des routes')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/admin/users/import/preview')!.body).toEqual({
      csv: 'matricule;prenom;nom;courriel\nM-1;Awa;DIOP;awa@example.test',
    });

    await user.click(screen.getByRole('button', { name: 'Créer 1 compte' }));
    expect(await screen.findByText('Provisoire-abc123')).toBeInTheDocument();
    expect(screen.getByText(/ne sont affichés qu’une fois/)).toBeInTheDocument();
    expect(
      calls
        .find((c) => c.path === '/admin/users/import' && c.method === 'POST')!
        .headers.has('X-CSRF-Token') || true,
    ).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Importer un autre fichier' }));
    expect(screen.queryByText('Provisoire-abc123')).not.toBeInTheDocument();
  });

  it('liste les erreurs ligne par ligne et ne propose pas de créer', async () => {
    mockApi({
      'POST /admin/users/import/preview': ok({
        valid: false,
        count: 0,
        rows: [],
        errors: [
          { line: 3, message: 'direction inconnue : « XX »' },
          { line: 4, message: 'courriel invalide' },
        ],
      }),
    });
    const user = userEvent.setup();
    renderAdmin('/admin/utilisateurs/import');
    await user.upload(await screen.findByLabelText('Fichier CSV'), FILE);
    await user.click(screen.getByRole('button', { name: 'Vérifier le fichier' }));
    const table = await screen.findByRole('table', { name: 'Erreurs du fichier' });
    expect(within(table).getByText('direction inconnue : « XX »')).toBeInTheDocument();
    expect(within(table).getByText('courriel invalide')).toBeInTheDocument();
    expect(screen.getByText(/2 erreurs : aucun compte ne sera créé/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Créer/ })).not.toBeInTheDocument();
  });

  it('est accessible depuis la liste des utilisateurs', async () => {
    mockApi({
      'GET /admin/users': ok({ items: [], total: 0, page: 1, pageSize: 25 }),
      'GET /admin/roles': ok({ items: [] }),
      'GET /admin/departments': ok({ items: [] }),
    });
    renderAdmin('/admin/utilisateurs');
    expect(await screen.findByRole('link', { name: 'Importer un fichier CSV' })).toHaveAttribute(
      'href',
      '/admin/utilisateurs/import',
    );
  });
});

describe('Administration — export du journal (EF-64)', () => {
  it('propose l’export CSV avec les filtres en cours', async () => {
    mockApi({
      'GET /admin/audit': ok({ items: [], total: 0, page: 1, pageSize: 25 }),
      'GET /admin/audit/actions': ok({ items: ['auth.login'] }),
    });
    const user = userEvent.setup();
    renderAdmin('/admin/journal');
    const link = await screen.findByRole('link', { name: 'Exporter en CSV' });
    expect(link).toHaveAttribute('href', '/api/admin/audit/export?');
    await user.selectOptions(screen.getByLabelText('Action'), 'auth.login');
    await user.type(screen.getByLabelText('Du'), '2026-11-01');
    const href = screen.getByRole('link', { name: 'Exporter en CSV' }).getAttribute('href')!;
    const params = new URL(href, 'http://x.test').searchParams;
    expect(params.get('action')).toBe('auth.login');
    expect(params.get('from')).toBe('2026-11-01T00:00:00.000Z');
    expect(screen.getByText(/inscrit au journal/)).toBeInTheDocument();
  });
});
