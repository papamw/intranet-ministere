import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ADMIN_PROFILE } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';

const READER = { ...ADMIN_PROFILE, roles: ['agent'], permissions: ['statistics.read'] };
const publication = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  title: 'Trafic routier 2025',
  kind: 'report',
  summary: 'Comptages du réseau classé.',
  year: 2025,
  status: 'published',
  publishedAt: '2026-03-01T09:00:00.000Z',
  updatedAt: '2026-03-01T09:00:00.000Z',
  file: { name: 'trafic.xlsx', extension: 'xlsx', size: 20480 },
  ...over,
});
const page = (items: unknown[]) => ({ items, total: items.length, page: 1, pageSize: 10 });
const base = (manage: boolean, administer = false) => ({
  ...signedIn(READER),
  'GET /statistics/me': ok({ manage, administer }),
  'GET /statistics/publications': ok(page([publication()])),
  'GET /statistics/years': ok({ items: [2025] }),
});

describe('Statistiques', () => {
  it('un lecteur parcourt les publications ; pas de gestion', async () => {
    mockApi(base(false));
    renderApp('/statistiques');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Statistiques' }),
    ).toBeInTheDocument();
    const link = await screen.findByRole('link', { name: /Trafic routier 2025/ });
    expect(link).toHaveAttribute('href', '/statistiques/s1');
    expect(within(link).getByText('Rapport')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Nouvelle publication' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Responsables' })).not.toBeInTheDocument();
  });

  it('un responsable désigné publie, sans désigner d’autres responsables', async () => {
    mockApi(base(true));
    renderApp('/statistiques');
    expect(await screen.findByRole('link', { name: 'Nouvelle publication' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Responsables' })).not.toBeInTheDocument();
  });

  it('l’administrateur désigne un agent', async () => {
    const awa = {
      id: 'u-9',
      firstName: 'Awa',
      lastName: 'Ndiaye',
      employeeNumber: 'A-009',
      department: 'Direction des routes',
    };
    const calls = mockApi({
      ...base(true, true),
      'GET /statistics/managers': ok({ items: [] }),
      'GET /statistics/candidates': ok({ items: [awa] }),
      'POST /statistics/managers': ok({ items: [awa] }),
    });
    const user = userEvent.setup();
    renderApp('/statistiques/responsables');
    await user.type(await screen.findByLabelText('Nom ou matricule'), 'ndiaye');
    await user.click(screen.getByRole('button', { name: 'Chercher' }));
    await user.click(await screen.findByRole('button', { name: 'Désigner : Awa Ndiaye' }));
    expect(
      await screen.findByText('Awa Ndiaye est désormais responsable des statistiques.'),
    ).toBeInTheDocument();
    expect(JSON.stringify(calls)).toContain('u-9');
  });
});
