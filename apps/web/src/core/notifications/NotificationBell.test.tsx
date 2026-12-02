import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../api/client';
import { ADMIN_PROFILE, HOME_DATA } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';

const note = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  type: 'news.published',
  content: `Nouvelle annonce : « Titre ${id} »`,
  link: `/actualites/${id}`,
  read: false,
  createdAt: '2026-11-05T09:30:00.000Z',
  ...extra,
});
const page = (
  items: unknown[],
  unread = items.filter((i) => !(i as { read: boolean }).read).length,
) => ({ items, total: items.length, unread, page: 1, pageSize: 10 });

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(undefined);
});

describe('cloche de notifications (EF-05)', () => {
  it('annonce le nombre de non-lues dans son nom accessible, et le badge est caché aux lecteurs d’écran', async () => {
    mockApi({
      ...signedIn(),
      'GET /notifications': ok(page([note('a'), note('b'), note('c', { read: true })])),
    });
    renderApp('/');
    const bell = await screen.findByRole('button', { name: 'Notifications, 2 non lues' });
    expect(within(bell).getByText('2')).toHaveAttribute('aria-hidden', 'true');
  });

  it('sans notification non lue : pas de badge, nom simple', async () => {
    mockApi(signedIn());
    renderApp('/');
    const bell = await screen.findByRole('button', { name: 'Notifications' });
    expect(within(bell).queryByText('0')).not.toBeInTheDocument();
  });

  it('s’ouvre sur la liste (type, texte, date), se ferme avec Échap et rend le focus au bouton', async () => {
    mockApi({
      ...signedIn(),
      'GET /notifications': ok(page([note('a'), note('b', { read: true })])),
    });
    const user = userEvent.setup();
    renderApp('/');
    const bell = await screen.findByRole('button', { name: /Notifications, 1 non lue/ });
    await user.click(bell);
    expect(bell).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByText('Nouvelle annonce : « Titre a »')).toBeInTheDocument();
    expect(screen.getByText(/Nouvelle annonce · non lue/)).toBeInTheDocument();
    expect(screen.getAllByText('05/11/2026 09:30')).toHaveLength(2);
    await user.keyboard('{Escape}');
    expect(bell).toHaveAttribute('aria-expanded', 'false');
    expect(bell).toHaveFocus();
  });

  it('un clic marque la notification comme lue (avec le jeton CSRF) et ouvre la publication', async () => {
    const calls = mockApi({
      ...signedIn(),
      'GET /notifications': ok(page([note('a')])),
      'POST /notifications/a/read': () => ({ status: 204 }),
      'GET /news/a': ok({
        id: 'a',
        title: 'Titre a',
        body: '<p>Texte</p>',
        excerpt: '',
        category: null,
        author: null,
        status: 'published',
        pinned: false,
        publishedAt: '2026-11-05T09:00:00.000Z',
        scheduled: false,
        expiresAt: null,
        reference: null,
        version: 1,
        submittedAt: null,
        updatedAt: '2026-11-05T09:00:00.000Z',
        rejectionReason: null,
        supersededById: null,
        supersedesId: null,
        locked: false,
        versions: [],
        abilities: {},
        image: null,
        attachments: [],
      }),
      'GET /news/categories': ok({ items: [] }),
    });
    const user = userEvent.setup();
    renderApp('/');
    await user.click(await screen.findByRole('button', { name: /Notifications, 1 non lue/ }));
    await user.click(await screen.findByRole('button', { name: /Titre a/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Titre a' })).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/notifications/a/read')!.headers.get('X-CSRF-Token')).toBe(
      ADMIN_PROFILE.csrfToken,
    );
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument(); // plus de non-lue
  });

  it('« Tout marquer comme lu » vide le compteur', async () => {
    const calls = mockApi({
      ...signedIn(),
      'GET /notifications': ok(page([note('a'), note('b')])),
      'POST /notifications/read-all': () => ({ status: 204 }),
    });
    const user = userEvent.setup();
    renderApp('/');
    await user.click(await screen.findByRole('button', { name: /2 non lues/ }));
    await user.click(await screen.findByRole('button', { name: 'Tout marquer comme lu' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument(),
    );
    expect(calls.some((c) => c.path === '/notifications/read-all')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Tout marquer comme lu' })).not.toBeInTheDocument();
  });

  it('dit quand il n’y a rien, et signale une erreur de chargement', async () => {
    mockApi(signedIn());
    const user = userEvent.setup();
    const first = renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Notifications' }));
    expect(await screen.findByText('Aucune notification.')).toBeInTheDocument();
    first.unmount();

    mockApi({ ...signedIn(), 'GET /notifications': () => ({ status: 500, body: {} }) });
    renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Notifications' }));
    expect(
      await screen.findByText('Les notifications n’ont pas pu être chargées.'),
    ).toBeInTheDocument();
  });

  it('l’accueil et la cloche ne cassent pas quand les notifications échouent', async () => {
    mockApi({ ...signedIn(), 'GET /notifications': () => ({ status: 500, body: {} }) });
    renderApp('/');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: `Bonjour, ${HOME_DATA.greeting.firstName}`,
      }),
    ).toBeInTheDocument();
  });
});
