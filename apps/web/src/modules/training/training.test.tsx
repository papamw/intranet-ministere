import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ADMIN_PROFILE } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';

const AGENT = { ...ADMIN_PROFILE, roles: ['agent'], permissions: ['training.read'] };
const MANAGER = {
  ...ADMIN_PROFILE,
  roles: ['agent', 'editor'],
  permissions: ['training.read', 'training.manage'],
};

const course = (over: Record<string, unknown> = {}) => ({
  id: 'c1',
  title: 'Excel avancé',
  description: 'Tableaux croisés dynamiques et formules.',
  audience: 'Agents administratifs',
  duration: '2 jours',
  mode: 'onsite',
  location: 'Salle Baobab',
  instructor: 'M. Ndiaye',
  theme: 'Bureautique',
  active: true,
  ...over,
});
const session = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  startsAt: '2030-03-04T09:00:00.000Z',
  endsAt: '2030-03-04T17:00:00.000Z',
  deadline: '2030-03-01T09:00:00.000Z',
  capacity: 10,
  taken: 4,
  waiting: 0,
  state: 'open',
  mine: null,
  ...over,
});
const catalog = (items = [course()]) => ({
  total: items.length,
  page: 1,
  pageSize: 20,
  themes: ['Bureautique', 'Sécurité'],
  items: items.map((c) => ({ ...c, nextSession: '2030-03-04T09:00:00.000Z' })),
});

describe('Formations', () => {
  it('affiche le catalogue avec thème, mode, durée et prochaine session', async () => {
    mockApi({ ...signedIn(AGENT), 'GET /training/courses': ok(catalog()) });
    renderApp('/formations');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Formations' }),
    ).toBeInTheDocument();
    const card = await screen.findByRole('article', { name: 'Excel avancé' });
    expect(within(card).getByText('Bureautique')).toBeInTheDocument();
    expect(within(card).getByText('Présentiel')).toBeInTheDocument();
    expect(within(card).getByText('2 jours')).toBeInTheDocument();
    expect(within(card).getByText('Prochaine session : 04/03/2030')).toBeInTheDocument();
    expect(screen.getByText('1 formation')).toBeInTheDocument();
  });

  it('envoie la recherche et le thème au serveur', async () => {
    const calls = mockApi({ ...signedIn(AGENT), 'GET /training/courses': ok(catalog()) });
    renderApp('/formations');
    await userEvent.type(await screen.findByLabelText('Rechercher une formation'), 'excel');
    await userEvent.click(screen.getByRole('button', { name: 'Rechercher' }));
    await userEvent.selectOptions(screen.getByLabelText('Thème'), 'Sécurité');
    const queries = calls.filter((c) => c.path === '/training/courses').map((c) => c.query);
    expect(queries.some((q) => q.get('q') === 'excel')).toBe(true);
    expect(queries.some((q) => q.get('theme') === 'Sécurité')).toBe(true);
  });

  it('un agent s’inscrit à une session ouverte', async () => {
    const calls = mockApi({
      ...signedIn(AGENT),
      'GET /training/courses/c1': ok({ ...course(), sessions: [session()] }),
      'POST /training/sessions/s1/enroll': ok({ status: 'enrolled' }),
    });
    renderApp('/formations/c1');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Excel avancé' }),
    ).toBeInTheDocument();
    const card = await screen.findByRole('article', { name: 'la session du 04/03/2030' });
    expect(within(card).getByText('4 / 10 places')).toBeInTheDocument();
    expect(within(card).getByText('Ouverte')).toBeInTheDocument();
    await userEvent.click(
      within(card).getByRole('button', { name: 'S’inscrire à la session du 04/03/2030' }),
    );
    expect(
      calls.some((c) => c.path === '/training/sessions/s1/enroll' && c.method === 'POST'),
    ).toBe(true);
  });

  it('une session complète propose la liste d’attente ; la position est annoncée en texte', async () => {
    mockApi({
      ...signedIn(AGENT),
      'GET /training/courses/c1': ok({
        ...course(),
        sessions: [
          session({ state: 'full', taken: 10, waiting: 3 }),
          session({
            id: 's2',
            startsAt: '2030-04-04T09:00:00.000Z',
            endsAt: '2030-04-04T17:00:00.000Z',
            deadline: '2030-04-01T09:00:00.000Z',
            state: 'full',
            taken: 10,
            waiting: 2,
            mine: { status: 'waitlist', position: 2 },
          }),
        ],
      }),
    });
    renderApp('/formations/c1');
    const first = await screen.findByRole('article', { name: 'la session du 04/03/2030' });
    expect(within(first).getByText('Complète')).toBeInTheDocument();
    expect(within(first).getByText('3 personnes en attente')).toBeInTheDocument();
    expect(
      within(first).getByRole('button', { name: /Rejoindre la liste d’attente/ }),
    ).toBeInTheDocument();
    const second = screen.getByRole('article', { name: 'la session du 04/04/2030' });
    expect(within(second).getByText('Liste d’attente : position 2')).toBeInTheDocument();
    expect(within(second).queryByRole('button', { name: /S’inscrire/ })).not.toBeInTheDocument();
    expect(within(second).getByRole('button', { name: /Se désinscrire/ })).toBeInTheDocument();
  });

  it('une session annulée ou terminée n’a pas de bouton d’inscription', async () => {
    mockApi({
      ...signedIn(AGENT),
      'GET /training/courses/c1': ok({
        ...course(),
        sessions: [session({ state: 'cancelled' }), session({ id: 's9', state: 'finished' })],
      }),
    });
    renderApp('/formations/c1');
    await screen.findAllByRole('article');
    expect(screen.queryByRole('button', { name: /S’inscrire/ })).not.toBeInTheDocument();
    expect(screen.getByText('Annulée')).toBeInTheDocument();
    expect(screen.getByText('Terminée')).toBeInTheDocument();
  });

  it('un message du serveur (409) s’affiche en alerte', async () => {
    mockApi({
      ...signedIn(AGENT),
      'GET /training/courses/c1': ok({ ...course(), sessions: [session()] }),
      'POST /training/sessions/s1/enroll': () => ({
        status: 409,
        body: { message: 'Les inscriptions à cette session sont closes.' },
      }),
    });
    renderApp('/formations/c1');
    await userEvent.click(await screen.findByRole('button', { name: /S’inscrire à la session/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('closes');
  });

  it('un agent ne voit ni la gestion ni les inscrits', async () => {
    mockApi({
      ...signedIn(AGENT),
      'GET /training/courses/c1': ok({ ...course(), sessions: [session()] }),
    });
    renderApp('/formations/c1');
    await screen.findByRole('article', { name: 'la session du 04/03/2030' });
    expect(screen.queryByRole('link', { name: 'Modifier la formation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Nouvelle formation' })).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Ajouter une session' })).not.toBeInTheDocument();
  });

  it('le responsable ajoute une session avec des dates cohérentes', async () => {
    const calls = mockApi({
      ...signedIn(MANAGER),
      'GET /training/courses/c1': ok({ ...course(), sessions: [] }),
      'POST /training/courses/c1/sessions': ok({ id: 's5' }),
    });
    renderApp('/formations/c1');
    const form = await screen.findByRole('form', { name: 'Ajouter une session' });
    fireEvent.change(within(form).getByLabelText('Début (heure de Dakar)'), {
      target: { value: '2030-05-06T09:00' },
    });
    fireEvent.change(within(form).getByLabelText('Fin'), { target: { value: '2030-05-06T08:00' } });
    fireEvent.change(within(form).getByLabelText('Date limite d’inscription'), {
      target: { value: '2030-05-03T09:00' },
    });
    fireEvent.change(within(form).getByLabelText('Capacité'), { target: { value: '12' } });
    await userEvent.click(within(form).getByRole('button', { name: 'Ajouter une session' }));
    expect(await within(form).findByText('La fin doit suivre le début.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/sessions'))).toBe(false);
    fireEvent.change(within(form).getByLabelText('Fin'), { target: { value: '2030-05-06T17:00' } });
    await userEvent.click(within(form).getByRole('button', { name: 'Ajouter une session' }));
    const sent = calls.find(
      (c) => c.method === 'POST' && c.path === '/training/courses/c1/sessions',
    );
    expect(sent?.body).toEqual({
      startsAt: '2030-05-06T09:00:00.000Z',
      endsAt: '2030-05-06T17:00:00.000Z',
      deadline: '2030-05-03T09:00:00.000Z',
      capacity: 12,
    });
  });

  it('le responsable annule une session après confirmation', async () => {
    const calls = mockApi({
      ...signedIn(MANAGER),
      'GET /training/courses/c1': ok({ ...course(), sessions: [session()] }),
      'POST /training/sessions/s1/cancel': ok({ id: 's1' }),
    });
    renderApp('/formations/c1');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Annuler la session du 04/03/2030' }),
    );
    expect(calls.some((c) => c.path === '/training/sessions/s1/cancel')).toBe(false);
    await userEvent.click(
      screen.getByRole('button', { name: 'Confirmer l’annulation de la session' }),
    );
    expect(calls.some((c) => c.path === '/training/sessions/s1/cancel')).toBe(true);
  });

  it('inscrits : la présence se saisit seulement une fois la session commencée', async () => {
    const enrollee = (id: string, first: string, status = 'enrolled') => ({
      userId: id,
      firstName: first,
      lastName: 'DIOP',
      email: first.toLowerCase() + '@example.test',
      department: 'DSSI',
      status,
    });
    const calls = mockApi({
      ...signedIn(MANAGER),
      'GET /training/sessions/s1/enrollments': ok({
        session: {
          id: 's1',
          course: 'Excel avancé',
          startsAt: '2020-03-04T09:00:00.000Z',
          endsAt: '2020-03-04T17:00:00.000Z',
          capacity: 5,
          started: true,
        },
        items: [enrollee('u1', 'Awa'), enrollee('u2', 'Moussa', 'waitlist')],
      }),
      'PUT /training/sessions/s1/attendance': ok({ updated: 1 }),
    });
    renderApp('/formations/sessions/s1/inscrits');
    expect(await screen.findByRole('heading', { level: 1, name: 'Inscrits' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Exporter la liste (CSV)' })).toHaveAttribute(
      'href',
      '/api/training/sessions/s1/export',
    );
    await userEvent.selectOptions(screen.getByLabelText('Présence de Awa DIOP'), 'present');
    expect(screen.queryByLabelText('Présence de Moussa DIOP')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer la présence' }));
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      entries: [{ userId: 'u1', status: 'present' }],
    });
  });

  it('avant le début, la saisie de présence est désactivée et expliquée', async () => {
    mockApi({
      ...signedIn(MANAGER),
      'GET /training/sessions/s1/enrollments': ok({
        session: {
          id: 's1',
          course: 'Excel avancé',
          startsAt: '2099-03-04T09:00:00.000Z',
          endsAt: '2099-03-04T17:00:00.000Z',
          capacity: 5,
          started: false,
        },
        items: [
          {
            userId: 'u1',
            firstName: 'Awa',
            lastName: 'DIOP',
            email: 'a@example.test',
            department: null,
            status: 'enrolled',
          },
        ],
      }),
    });
    renderApp('/formations/sessions/s1/inscrits');
    expect(await screen.findByLabelText('Présence de Awa DIOP')).toBeDisabled();
    expect(
      screen.getByText('La présence se saisit à partir du début de la session.'),
    ).toBeInTheDocument();
  });

  it('un agent est renvoyé du formulaire de création et des inscrits vers le catalogue', async () => {
    mockApi({ ...signedIn(AGENT), 'GET /training/courses': ok(catalog()) });
    const first = renderApp('/formations/nouvelle');
    expect(await screen.findByRole('article', { name: 'Excel avancé' })).toBeInTheDocument();
    first.unmount();
    mockApi({ ...signedIn(AGENT), 'GET /training/courses': ok(catalog()) });
    renderApp('/formations/sessions/s1/inscrits');
    expect(await screen.findByRole('article', { name: 'Excel avancé' })).toBeInTheDocument();
  });

  it('le responsable crée une formation', async () => {
    const calls = mockApi({
      ...signedIn(MANAGER),
      'POST /training/courses': ok({ id: 'c9' }),
      'GET /training/courses/c9': ok({ ...course({ id: 'c9', title: 'Nouvelle' }), sessions: [] }),
    });
    renderApp('/formations/nouvelle');
    await userEvent.type(await screen.findByLabelText('Titre'), 'Gestion du temps');
    await userEvent.type(screen.getByLabelText('Description'), 'Organiser sa semaine.');
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Nouvelle' })).toBeInTheDocument();
    expect(
      calls.find((c) => c.method === 'POST' && c.path === '/training/courses')?.body,
    ).toMatchObject({
      title: 'Gestion du temps',
      description: 'Organiser sa semaine.',
      mode: 'onsite',
    });
  });
});
