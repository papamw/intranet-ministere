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

const SETTINGS = {
  ministryName: 'Ministère des Infrastructures',
  sessionIdleMinutes: 30,
  maxFileSizeMb: 100,
  allowedExtensions: ['pdf', 'docx'],
  availableExtensions: [
    { extension: 'pdf', family: 'document' },
    { extension: 'docx', family: 'document' },
    { extension: 'csv', family: 'data' },
  ],
  maxFileSizeCeilingMb: 200,
  logo: null,
};

describe('Administration — paramètres (EF-65)', () => {
  it('affiche les valeurs actuelles, sans proposer de logiciel parmi les types', async () => {
    mockApi({ 'GET /admin/settings': ok(SETTINGS) });
    renderAdmin('/admin/parametres');
    expect(await screen.findByLabelText('Nom du ministère')).toHaveValue(
      'Ministère des Infrastructures',
    );
    expect(screen.getByLabelText(/Durée d’inactivité/)).toHaveValue(30);
    expect(screen.getByLabelText(/Taille maximale d’un fichier \(Mo, 200 au plus\)/)).toHaveValue(
      100,
    );
    expect(screen.getByRole('checkbox', { name: '.pdf' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: '.csv' })).not.toBeChecked();
    expect(screen.queryByRole('checkbox', { name: '.exe' })).not.toBeInTheDocument();
    expect(
      screen.getByText('Aucun logo personnalisé : le logo par défaut est affiché.'),
    ).toBeInTheDocument();
  });

  it('enregistre les modifications et confirme', async () => {
    const calls = mockApi({
      'GET /admin/settings': ok(SETTINGS),
      'PATCH /admin/settings': ok({ ...SETTINGS, sessionIdleMinutes: 45 }),
    });
    const user = userEvent.setup();
    renderAdmin('/admin/parametres');
    const idle = await screen.findByLabelText(/Durée d’inactivité/);
    await user.clear(idle);
    await user.type(idle, '45');
    await user.click(screen.getByRole('checkbox', { name: '.csv' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer les paramètres' }));
    expect(await screen.findByText('Paramètres enregistrés.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({
      ministryName: 'Ministère des Infrastructures',
      sessionIdleMinutes: 45,
      maxFileSizeMb: 100,
      allowedExtensions: ['pdf', 'docx', 'csv'],
    });
  });

  it('montre l’erreur du serveur sans perdre la saisie', async () => {
    mockApi({
      'GET /admin/settings': ok(SETTINGS),
      'PATCH /admin/settings': () => ({
        status: 400,
        body: { message: 'Au plus 200 Mo (plafond du serveur web)' },
      }),
    });
    const user = userEvent.setup();
    renderAdmin('/admin/parametres');
    const size = await screen.findByLabelText(/Taille maximale/);
    await user.clear(size);
    await user.type(size, '500');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les paramètres' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Au plus 200 Mo');
    expect(size).toHaveValue(500);
  });

  it('dit l’état du logo, y compris tant qu’il est en analyse, et permet de revenir au logo par défaut', async () => {
    const calls = mockApi({
      'GET /admin/settings': ok({
        ...SETTINGS,
        logo: { name: 'logo.png', size: 1200, scanStatus: 'pending' },
      }),
      'DELETE /admin/settings/logo': () => ({ status: 204 }),
    });
    const user = userEvent.setup();
    renderAdmin('/admin/parametres');
    expect(
      await screen.findByText('Logo actuel : logo.png (analyse en cours)'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remplacer le logo' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Revenir au logo par défaut' }));
    expect(await screen.findByText('Le logo par défaut est rétabli.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
  });
});

describe('Administration — architecture (EF-66)', () => {
  const mod = (id: string, name: string, extra: object = {}) => ({
    id,
    name,
    description: null,
    version: '0.2.0',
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

  it('génère le schéma depuis la table des modules, avec un tableau équivalent et l’état en toutes lettres', async () => {
    mockApi({
      'GET /admin/modules': ok({
        coreVersion: '1.4.0',
        items: [
          mod('home', 'Accueil', { core: true }),
          mod('tools', 'Outils informatiques', { enabled: false }),
          mod('rooms', 'Réservation de salles', {
            row: 'complementary',
            enabled: false,
            comingSoon: true,
          }),
        ],
      }),
    });
    renderAdmin('/admin/architecture');
    const figure = await screen.findByRole('img', { name: 'Schéma de la plateforme' });
    expect(within(figure).getByText('Noyau — version 1.4.0')).toBeInTheDocument();
    expect(figure).toHaveTextContent(/Outils.*informatiques/);
    expect(within(figure).getByText('Recherche')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Modules installés' });
    const row = (name: string) => within(table).getByRole('row', { name: new RegExp(name) });
    expect(row('Accueil')).toHaveTextContent('Noyau (toujours actif)');
    expect(row('Outils informatiques')).toHaveTextContent('Désactivé');
    expect(row('Réservation de salles')).toHaveTextContent('Bientôt disponible');
    expect(row('Réservation de salles')).toHaveTextContent('Modules complémentaires');
  });
});
