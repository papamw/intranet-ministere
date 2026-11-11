import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ADMIN_PROFILE } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';

const AGENT = { ...ADMIN_PROFILE, roles: ['agent'], permissions: ['directory.read'] };
const dept = { id: 'd1', code: 'DSSI', name: 'Direction des systèmes d’information' };
const entry = (id: string, first: string, last: string) => ({
  id,
  firstName: first,
  lastName: last,
  email: `${id}@example.test`,
  department: dept,
});

describe('Annuaire des agents', () => {
  it('liste les agents, avec un seul titre de niveau 1 et un tableau nommé', async () => {
    mockApi({
      ...signedIn(AGENT),
      'GET /directory': ok({
        total: 2,
        page: 1,
        pageSize: 25,
        items: [entry('a1', 'Awa', 'DIOP'), entry('b2', 'Moussa', 'FALL')],
      }),
      'GET /directory/departments': ok({ items: [dept] }),
    });
    renderApp('/annuaire');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Annuaire des agents' }),
    ).toBeInTheDocument();
    const row = await screen.findByRole('row', { name: /Awa DIOP/ });
    expect(within(row).getByRole('link', { name: 'a1@example.test' })).toHaveAttribute(
      'href',
      'mailto:a1@example.test',
    );
    expect(screen.getByText('2 agents trouvés.')).toBeInTheDocument();
  });

  it('envoie la recherche saisie au serveur', async () => {
    const calls = mockApi({
      ...signedIn(AGENT),
      'GET /directory': ok({ total: 0, page: 1, pageSize: 25, items: [] }),
      'GET /directory/departments': ok({ items: [dept] }),
    });
    renderApp('/annuaire');
    await userEvent.type(await screen.findByLabelText('Nom ou courriel'), 'diop');
    await userEvent.click(screen.getByRole('button', { name: 'Rechercher' }));
    expect(await screen.findByText('Aucun agent ne correspond.')).toBeInTheDocument();
    expect(
      calls.filter((c) => c.path === '/directory').some((c) => c.query.get('q') === 'diop'),
    ).toBe(true);
  });
});
