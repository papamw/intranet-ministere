import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ADMIN_PROFILE } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';
import { today } from './time';

const AGENT = { ...ADMIN_PROFILE, roles: ['agent'], permissions: ['rooms.read', 'rooms.book'] };
const MANAGER = {
  ...ADMIN_PROFILE,
  roles: ['agent', 'editor'],
  permissions: ['rooms.read', 'rooms.book', 'rooms.manage'],
};

const room = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  name,
  building: 'Bâtiment A',
  floor: '1er',
  capacity: 10,
  equipment: ['projector'],
  active: true,
  ...over,
});
const day = today();
const availability = (busy: Record<string, unknown>[] = []) => ({
  date: day,
  openHour: 8,
  closeHour: 10,
  maxHours: 4,
  slotMinutes: 30,
  rooms: [
    { ...room('r1', 'Salle Baobab'), busy },
    { ...room('r2', 'Salle Sahel'), busy: [] },
  ],
});

describe('Réservation de salles', () => {
  it('affiche la grille : « Libre » ou « Occupée » en texte, sans objet pour un autre agent', async () => {
    mockApi({
      ...signedIn(AGENT),
      'GET /rooms/availability': ok(
        availability([
          { startsAt: `${day}T08:00:00.000Z`, endsAt: `${day}T09:00:00.000Z`, mine: false },
        ]),
      ),
    });
    renderApp('/salles');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Réservation de salles' }),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table');
    const row8 = within(table).getByRole('row', { name: /^08:00/ });
    expect(within(row8).getByText('Occupée')).toBeInTheDocument();
    expect(
      within(row8).getByRole('link', { name: 'Réserver Salle Sahel à 08:00' }),
    ).toHaveAttribute('href', `/salles/reserver?room=r2&date=${day}&start=08:00`);
    const row9 = within(table).getByRole('row', { name: /^09:00/ });
    expect(
      within(row9).getByRole('link', { name: 'Réserver Salle Baobab à 09:00' }),
    ).toBeInTheDocument();
  });

  it('le demandeur voit « Ma réservation » avec son objet', async () => {
    mockApi({
      ...signedIn(AGENT),
      'GET /rooms/availability': ok(
        availability([
          {
            id: 'b1',
            title: 'Comité de pilotage',
            startsAt: `${day}T08:00:00.000Z`,
            endsAt: `${day}T09:00:00.000Z`,
            mine: true,
          },
        ]),
      ),
    });
    renderApp('/salles');
    const cells = await screen.findAllByText(/Ma réservation/);
    // Le créneau d'une heure occupe deux lignes ; l'objet n'est écrit qu'à la première.
    expect(cells).toHaveLength(2);
    expect(cells[0]).toHaveTextContent('Comité de pilotage');
    expect(cells[1]).not.toHaveTextContent('Comité');
  });

  it('un gestionnaire annule la réservation d’autrui avec un motif obligatoire', async () => {
    const calls = mockApi({
      ...signedIn(MANAGER),
      'GET /rooms/availability': ok(
        availability([
          {
            id: 'b9',
            title: 'Réunion X',
            requester: 'Moussa Fall',
            startsAt: `${day}T08:00:00.000Z`,
            endsAt: `${day}T09:00:00.000Z`,
            mine: false,
          },
        ]),
      ),
      'POST /rooms/bookings/b9/cancel': ok({}),
    });
    renderApp('/salles');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Annuler la réservation de Salle Baobab à 08:00' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Annuler la réservation' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Indiquez un motif');
    await userEvent.type(screen.getByLabelText(/Motif de l’annulation/), 'Travaux');
    await userEvent.click(screen.getByRole('button', { name: 'Annuler la réservation' }));
    await screen.findByRole('table');
    expect(calls.find((c) => c.path === '/rooms/bookings/b9/cancel')?.body).toEqual({
      reason: 'Travaux',
    });
  });

  it('réserve : le formulaire envoie la salle, l’horaire et l’objet', async () => {
    const calls = mockApi({
      ...signedIn(AGENT),
      'GET /rooms': ok({ items: [room('r1', 'Salle Baobab')] }),
      'GET /rooms/availability': ok(availability()),
      'POST /rooms/bookings': ok({ id: 'b1' }),
      'GET /rooms/bookings/mine': ok({ items: [] }),
    });
    renderApp(`/salles/reserver?room=r1&date=${day}&start=08:30`);
    await userEvent.type(await screen.findByLabelText('Objet de la réunion'), 'Point hebdomadaire');
    await userEvent.click(screen.getByRole('button', { name: 'Réserver' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mes réservations' }),
    ).toBeInTheDocument();
    expect(
      calls.find((c) => c.path === '/rooms/bookings' && c.method === 'POST')?.body,
    ).toMatchObject({
      roomId: 'r1',
      title: 'Point hebdomadaire',
      startsAt: `${day}T08:30:00.000Z`,
      endsAt: `${day}T09:30:00.000Z`,
      attendees: 1,
    });
  });

  it('refuse côté formulaire un nombre de participants supérieur à la capacité', async () => {
    mockApi({
      ...signedIn(AGENT),
      'GET /rooms': ok({ items: [room('r1', 'Petite salle', { capacity: 4 })] }),
      'GET /rooms/availability': ok(availability()),
    });
    renderApp('/salles/reserver');
    await userEvent.type(await screen.findByLabelText('Objet de la réunion'), 'Atelier');
    const n = screen.getByLabelText('Nombre de participants');
    await userEvent.clear(n);
    await userEvent.type(n, '9');
    await userEvent.click(screen.getByRole('button', { name: 'Réserver' }));
    expect(
      await screen.findByText('Cette salle accueille 4 personnes au plus.'),
    ).toBeInTheDocument();
  });

  it('un conflit du serveur (409) est expliqué en français', async () => {
    mockApi({
      ...signedIn(AGENT),
      'GET /rooms': ok({ items: [room('r1', 'Salle Baobab')] }),
      'GET /rooms/availability': ok(availability()),
      'POST /rooms/bookings': () => ({
        status: 409,
        body: { message: 'Ce créneau est déjà réservé.' },
      }),
    });
    renderApp('/salles/reserver');
    await userEvent.type(await screen.findByLabelText('Objet de la réunion'), 'Atelier');
    await userEvent.click(screen.getByRole('button', { name: 'Réserver' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('vient d’être réservé');
  });

  it('« Mes réservations » : annuler demande une confirmation', async () => {
    const future = new Date(Date.now() + 86_400_000);
    const iso = (h: number) =>
      `${future.toISOString().slice(0, 10)}T${String(h).padStart(2, '0')}:00:00.000Z`;
    const calls = mockApi({
      ...signedIn(AGENT),
      'GET /rooms/bookings/mine': ok({
        items: [
          {
            id: 'b1',
            roomId: 'r1',
            room: { id: 'r1', name: 'Salle Baobab', building: 'A' },
            title: 'Revue mensuelle',
            startsAt: iso(9),
            endsAt: iso(10),
            attendees: 3,
            status: 'confirmed',
          },
          {
            id: 'b2',
            roomId: 'r1',
            room: { id: 'r1', name: 'Salle Baobab', building: 'A' },
            title: 'Ancienne',
            startsAt: iso(11),
            endsAt: iso(12),
            attendees: 3,
            status: 'cancelled',
            cancelReason: 'Travaux',
          },
        ],
      }),
      'POST /rooms/bookings/b1/cancel': ok({}),
    });
    renderApp('/salles/mes-reservations');
    const card = await screen.findByRole('article', { name: 'Revue mensuelle' });
    await userEvent.click(within(card).getByRole('button', { name: 'Annuler' }));
    expect(calls.some((c) => c.path === '/rooms/bookings/b1/cancel')).toBe(false);
    await userEvent.click(within(card).getByRole('button', { name: 'Confirmer l’annulation' }));
    expect(calls.some((c) => c.path === '/rooms/bookings/b1/cancel')).toBe(true);
    const old = screen.getByRole('article', { name: 'Ancienne' });
    expect(within(old).getByText('Annulée')).toBeInTheDocument();
    expect(within(old).getByText(/Motif : Travaux/)).toBeInTheDocument();
    expect(within(old).queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument();
  });

  it('seuls les gestionnaires voient « Gérer les salles » et peuvent fermer une salle', async () => {
    mockApi({ ...signedIn(AGENT), 'GET /rooms/availability': ok(availability()) });
    const first = renderApp('/salles');
    await screen.findByRole('table');
    expect(screen.queryByRole('link', { name: 'Gérer les salles' })).not.toBeInTheDocument();
    first.unmount();

    const calls = mockApi({
      ...signedIn(MANAGER),
      'GET /rooms': ok({ items: [room('r1', 'Salle Baobab')] }),
      'PATCH /rooms/r1': ok({}),
    });
    renderApp('/salles/gestion');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Fermer Salle Baobab à la réservation' }),
    );
    expect(calls.find((c) => c.path === '/rooms/r1')?.body).toEqual({ active: false });
  });

  it('un agent sans le droit de gérer est renvoyé à la grille', async () => {
    mockApi({ ...signedIn(AGENT), 'GET /rooms/availability': ok(availability()) });
    renderApp('/salles/gestion');
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });
});
