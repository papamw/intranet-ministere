import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../../core/api/client';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';
import {
  CATEGORIES,
  CONTRIBUTOR,
  EDITOR,
  MANAGER,
  READER,
  detail,
  page,
  summary,
} from './fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(undefined);
});

describe('Actualités — liste (EF-20)', () => {
  const base = (profile = READER) => ({
    ...signedIn(profile),
    'GET /news/categories': ok(CATEGORIES),
  });

  it('liste les publications avec catégorie, date, auteur et extrait ; un seul h1', async () => {
    mockApi({
      ...base(),
      'GET /news': ok(
        page([summary('a', { reference: 'N° 12/2026', pinned: true }), summary('b')]),
      ),
    });
    renderApp('/actualites');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Actualités et annonces' }),
    ).toBeInTheDocument();
    const items = (await screen.findAllByRole('heading', { level: 2 })).map((h) => h.textContent);
    expect(items).toEqual(['Titre a', 'Titre b']);
    expect(screen.getByRole('link', { name: 'Titre a' })).toHaveAttribute('href', '/actualites/a');
    expect(screen.getAllByText('Informatique').length).toBeGreaterThan(0);
    expect(screen.getByText('N° 12/2026')).toBeInTheDocument();
    expect(screen.getByText('À la une')).toBeInTheDocument();
    expect(screen.getAllByText(/04\/11\/2026 · par Moussa Fall/)).toHaveLength(2);
    expect(screen.getByText('Extrait a.')).toBeInTheDocument();
  });

  it('filtre par catégorie : « Toutes » puis chaque catégorie, avec la catégorie courante marquée', async () => {
    const calls = mockApi({ ...base(), 'GET /news': ok(page([summary('a')])) });
    const user = userEvent.setup();
    renderApp('/actualites');
    const filters = await screen.findByRole('navigation', { name: 'Filtrer par catégorie' });
    expect(within(filters).getByRole('link', { name: 'Toutes' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await user.click(await within(filters).findByRole('link', { name: 'Notes de service' }));
    expect(within(filters).getByRole('link', { name: 'Notes de service' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    const last = calls.filter((c) => c.path === '/news').at(-1)!;
    expect(last.query.get('category')).toBe('c-1');
  });

  it('pagine par 10 et dit quand il n’y a rien', async () => {
    const calls = mockApi({ ...base(), 'GET /news': ok(page([summary('a')], 23)) });
    const user = userEvent.setup();
    const first = renderApp('/actualites');
    expect(await screen.findByText('Page 1 sur 3 · 23 résultats')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Suivant' }));
    expect(
      calls
        .filter((c) => c.path === '/news')
        .at(-1)!
        .query.get('page'),
    ).toBe('2');
    first.unmount();

    mockApi({ ...base(), 'GET /news': ok(page([])) });
    renderApp('/actualites');
    expect(await screen.findByText('Aucune publication.')).toBeInTheDocument();
  });

  it('le menu du module et le bouton de rédaction suivent les droits', async () => {
    mockApi({ ...base(READER), 'GET /news': ok(page([])) });
    const reader = renderApp('/actualites');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('navigation', { name: 'Actualités' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Publier une actualité' })).not.toBeInTheDocument();
    reader.unmount();

    mockApi({ ...base(CONTRIBUTOR), 'GET /news': ok(page([])) });
    const contributor = renderApp('/actualites');
    let nav = await screen.findByRole('navigation', { name: 'Actualités' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['Actualités', 'Mes publications']);
    expect(screen.getByRole('link', { name: 'Publier une actualité' })).toBeInTheDocument();
    contributor.unmount();

    mockApi({ ...base(MANAGER), 'GET /news': ok(page([])) });
    renderApp('/actualites');
    nav = await screen.findByRole('navigation', { name: 'Actualités' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['Actualités', 'Mes publications', 'À valider', 'Agenda', 'Catégories']);
  });

  it('un lecteur qui tape l’adresse de rédaction revient à la liste', async () => {
    mockApi({ ...base(READER), 'GET /news': ok(page([])) });
    renderApp('/actualites/nouvelle');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Actualités et annonces' }),
    ).toBeInTheDocument();
  });
});

describe('Actualités — files « Mes publications » et « À valider »', () => {
  it('« Mes publications » : états dits en toutes lettres, filtre par état', async () => {
    const calls = mockApi({
      ...signedIn(CONTRIBUTOR),
      'GET /news/mine': ok(
        page([
          summary('a', { status: 'draft' }),
          summary('b', { status: 'rejected' }),
          summary('c', { status: 'published', scheduled: true }),
        ]),
      ),
    });
    const user = userEvent.setup();
    renderApp('/actualites/mes-publications');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mes publications' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Brouillon', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Refusée', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Programmée', { selector: 'span' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Soumise à validation' }));
    expect(
      calls
        .filter((c) => c.path === '/news/mine')
        .at(-1)!
        .query.get('status'),
    ).toBe('submitted');
  });

  it('« À valider » : par défaut les publications soumises', async () => {
    const calls = mockApi({
      ...signedIn(EDITOR),
      'GET /news/moderation': ok(page([summary('a', { status: 'submitted' })])),
    });
    renderApp('/actualites/a-valider');
    expect(await screen.findByRole('heading', { level: 1, name: 'À valider' })).toBeInTheDocument();
    expect(
      await screen.findByText('Soumise à validation', { selector: 'span' }),
    ).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/news/moderation')!.query.get('status')).toBe('submitted');
    expect(screen.getByRole('link', { name: 'Soumise à validation' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });
});

describe('Actualités — lecture et circuit de validation (EF-21, EF-23)', () => {
  const read = (
    id: string,
    d = detail(id),
    profile = READER,
    extra: Record<string, ReturnType<typeof ok>> = {},
  ) =>
    mockApi({
      ...signedIn(profile),
      'GET /news/categories': ok(CATEGORIES),
      [`GET /news/${id}`]: ok(d),
      ...extra,
    });

  it('affiche titre, catégorie, date, auteur et corps mis en forme', async () => {
    read('a', detail('a', { reference: 'N° 12/2026', expiresAt: '2026-12-31T23:59:59.000Z' }));
    renderApp('/actualites/a');
    expect(await screen.findByRole('heading', { level: 1, name: 'Titre a' })).toBeInTheDocument();
    expect(screen.getByText('Informatique')).toBeInTheDocument();
    expect(screen.getByLabelText('Référence N° 12/2026')).toBeInTheDocument();
    expect(screen.getByText(/Publiée le 04\/11\/2026/)).toBeInTheDocument();
    expect(screen.getByText(/par Moussa Fall/)).toBeInTheDocument();
    expect(screen.getByText(/Date de fin : 31\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Sous-titre' })).toBeInTheDocument();
    expect(screen.getByText('texte').tagName).toBe('STRONG');
    expect(within(screen.getByRole('article')).queryByRole('button')).not.toBeInTheDocument(); // un lecteur n'a aucune action
  });

  it('une publication introuvable ou interdite affiche l’erreur du serveur', async () => {
    mockApi({
      ...signedIn(READER),
      'GET /news/x': () => ({ status: 404, body: { message: 'Publication introuvable.' } }),
    });
    renderApp('/actualites/x');
    expect(await screen.findByText('Publication introuvable.')).toBeInTheDocument();
  });

  it('auteur, brouillon : propose Modifier, Soumettre, Supprimer ; la soumission met à jour l’état et annonce le résultat', async () => {
    const calls = read(
      'a',
      detail('a', { status: 'draft' }, { edit: true, submit: true, delete: true }),
      CONTRIBUTOR,
      {
        'POST /news/a/submit': ok(detail('a', { status: 'submitted' }, { withdraw: true })),
      },
    );
    const user = userEvent.setup();
    renderApp('/actualites/a');
    expect(await screen.findByText('Brouillon')).toBeInTheDocument();
    expect(screen.getByText(/visible que de son auteur et des éditeurs/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modifier' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publier' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Soumettre pour validation' }));
    expect(await screen.findByText('Publication soumise à validation.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST' && c.path === '/news/a/submit')).toBe(true);
    expect(screen.getByText('Soumise à validation', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retirer la soumission' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Soumettre pour validation' }),
    ).not.toBeInTheDocument();
  });

  it('éditeur, publication soumise : le panneau « Publier » envoie date différée, épinglage et date de fin', async () => {
    const calls = read(
      'a',
      detail('a', { status: 'submitted' }, { publish: true, reject: true, edit: true }),
      EDITOR,
      {
        'POST /news/a/publish': ok(
          detail(
            'a',
            { status: 'published', scheduled: true, publishedAt: '2030-01-02T08:30:00.000Z' },
            { archive: true, pin: true },
          ),
        ),
      },
    );
    const user = userEvent.setup();
    renderApp('/actualites/a');
    await user.click(await screen.findByRole('button', { name: 'Publier' }));
    const panel = screen.getByRole('form', { name: 'Publier' });
    await user.type(within(panel).getByLabelText(/Date de publication/), '2030-01-02T08:30');
    await user.type(within(panel).getByLabelText(/Date de fin/), '2030-02-01');
    await user.click(within(panel).getByRole('checkbox', { name: 'Mettre à la une' }));
    await user.click(within(panel).getByRole('button', { name: 'Confirmer la publication' }));

    expect(await screen.findByText('Publication validée.')).toBeInTheDocument();
    const body = calls.find((c) => c.path === '/news/a/publish')!.body as Record<string, unknown>;
    expect(body).toMatchObject({ pinned: true });
    expect(new Date(body.publishAt as string).getFullYear()).toBe(2030);
    expect(new Date(body.expiresAt as string).getMonth()).toBe(1);
    expect(screen.getByText('Programmée')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Archiver' })).toBeInTheDocument();
  });

  it('refus : le motif est obligatoire, puis envoyé ; l’auteur en est prévenu', async () => {
    const calls = read(
      'a',
      detail('a', { status: 'submitted' }, { publish: true, reject: true }),
      EDITOR,
      {
        'POST /news/a/reject': ok(
          detail('a', { status: 'rejected', rejectionReason: 'Texte à compléter.' }),
        ),
      },
    );
    const user = userEvent.setup();
    renderApp('/actualites/a');
    await user.click(await screen.findByRole('button', { name: 'Refuser' }));
    const panel = screen.getByRole('form', { name: 'Refuser' });
    await user.click(within(panel).getByRole('button', { name: 'Confirmer le refus' }));
    expect(
      within(panel).getByText(/3 caractères au moins/, { selector: '[class*="fieldError"]' }),
    ).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await user.type(within(panel).getByLabelText('Motif du refus'), 'Texte à compléter.');
    await user.click(within(panel).getByRole('button', { name: 'Confirmer le refus' }));
    expect(
      await screen.findByText('Publication refusée : l’auteur est prévenu.'),
    ).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/news/a/reject')!.body).toEqual({
      reason: 'Texte à compléter.',
    });
    expect(screen.getByText(/Motif du refus :/)).toBeInTheDocument();
    expect(screen.getByText(/Texte à compléter\./)).toBeInTheDocument();
  });

  it('affiche le refus du serveur (quatre yeux) sans changer la page', async () => {
    read('a', detail('a', { status: 'submitted' }, { publish: true }), EDITOR, {
      'POST /news/a/publish': () => ({
        status: 403,
        body: {
          message:
            'Vous ne pouvez pas valider votre propre publication : un autre éditeur doit la publier.',
        },
      }),
    });
    const user = userEvent.setup();
    renderApp('/actualites/a');
    await user.click(await screen.findByRole('button', { name: 'Publier' }));
    await user.click(screen.getByRole('button', { name: 'Confirmer la publication' }));
    expect(await screen.findByText(/propre publication/)).toBeInTheDocument();
    expect(screen.getByText('Soumise à validation', { selector: 'span' })).toBeInTheDocument();
  });

  it('épingle et désépingle une publication publiée', async () => {
    const calls = read('a', detail('a', {}, { pin: true, archive: true }), EDITOR, {
      'POST /news/a/pin': () => ({
        body: detail('a', { pinned: true }, { pin: true, archive: true }),
      }),
    });
    const user = userEvent.setup();
    renderApp('/actualites/a');
    await user.click(await screen.findByRole('button', { name: 'Mettre à la une' }));
    expect(await screen.findByText('Publication mise à la une.')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/news/a/pin')!.body).toEqual({ pinned: true });
    expect(screen.getByRole('button', { name: 'Retirer de la une' })).toBeInTheDocument();
  });

  it('suppression en deux temps, puis retour à « Mes publications »', async () => {
    const calls = read('a', detail('a', { status: 'draft' }, { delete: true }), CONTRIBUTOR, {
      'DELETE /news/a': () => ({ status: 204 }),
      'GET /news/mine': ok(page([])),
    });
    const user = userEvent.setup();
    renderApp('/actualites/a');
    await user.click(await screen.findByRole('button', { name: 'Supprimer' }));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mes publications' }),
    ).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
  });

  it('texte refusé : le motif est visible de l’auteur', async () => {
    read(
      'a',
      detail(
        'a',
        { status: 'rejected', rejectionReason: 'Citer la note de référence.' },
        { edit: true, submit: true },
      ),
      CONTRIBUTOR,
    );
    renderApp('/actualites/a');
    expect(await screen.findByText('Refusée', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(/Citer la note de référence\./)).toBeInTheDocument();
  });

  it('note remplacée : bandeau avec lien vers la nouvelle version, et liste des versions', async () => {
    read(
      'a',
      detail('a', {
        status: 'archived',
        reference: 'N° 12/2026',
        supersededById: 'b',
        versions: [
          { id: 'a', version: 1, status: 'archived' },
          { id: 'b', version: 2, status: 'published' },
        ],
      }),
    );
    renderApp('/actualites/a');
    expect(
      await screen.findByText(/remplacée par une nouvelle version \(version 2\)/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir la nouvelle version' })).toHaveAttribute(
      'href',
      '/actualites/b',
    );
    const versions = screen.getByRole('navigation', { name: 'Versions' });
    expect(within(versions).getByText('Version 1')).toHaveAttribute('aria-current', 'page');
    expect(within(versions).getByRole('link', { name: 'Version 2' })).toHaveAttribute(
      'href',
      '/actualites/b',
    );
  });

  it('« Créer une nouvelle version » ouvre l’éditeur de la nouvelle version', async () => {
    read('a', detail('a', { reference: 'N° 12/2026', locked: true }, { correct: true }), EDITOR, {
      'POST /news/a/correct': ok(
        detail(
          'v2',
          { status: 'draft', supersedesId: 'a', version: 2 },
          { edit: true, submit: true },
        ),
      ),
      'GET /news/v2': ok(
        detail('v2', { status: 'draft', supersedesId: 'a', version: 2 }, { edit: true }),
      ),
    });
    const user = userEvent.setup();
    renderApp('/actualites/a');
    await user.click(await screen.findByRole('button', { name: 'Créer une nouvelle version' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Modifier la publication' }),
    ).toBeInTheDocument();
    expect(await screen.findByLabelText('Titre')).toHaveValue('Titre v2');
  });

  it('restaurer une annonce expirée demande une nouvelle date de fin', async () => {
    const calls = mockApi({
      ...signedIn(EDITOR),
      'GET /news/a': ok(
        detail(
          'a',
          { status: 'archived', expiresAt: '2026-01-01T00:00:00.000Z' },
          { restore: true },
        ),
      ),
      'POST /news/a/restore': (req) =>
        req.body && 'expiresAt' in req.body
          ? { body: detail('a', {}, { archive: true }) }
          : {
              status: 400,
              body: {
                message: 'Données invalides',
                errors: [
                  {
                    field: 'expiresAt',
                    message: 'La date de fin est dépassée : indiquez une nouvelle date de fin',
                  },
                ],
              },
            },
    });
    const user = userEvent.setup();
    renderApp('/actualites/a');
    await user.click(await screen.findByRole('button', { name: 'Restaurer' }));
    const panel = await screen.findByRole('form', { name: 'Restaurer' });
    expect(within(panel).getByText(/La date de fin est dépassée/)).toBeInTheDocument();
    await user.type(within(panel).getByLabelText(/Date de fin/), '2031-01-01');
    await user.click(within(panel).getByRole('button', { name: 'Restaurer' }));
    expect(await screen.findByText('Publication restaurée.')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/news/a/restore')).toHaveLength(2);
  });
});

describe('Actualités — lecture : image et pièces jointes (EF-21, EF-22)', () => {
  it('montre l’image et les liens de téléchargement des fichiers sains', async () => {
    mockApi({
      ...signedIn(READER),
      'GET /news/p1': ok(
        detail('p1', {
          status: 'published',
          image: { id: 'i1', role: 'image', name: 'une.png', extension: 'png', size: 10 },
          attachments: [
            { id: 'a1', role: 'attachment', name: 'note.pdf', extension: 'pdf', size: 1_500_000 },
          ],
        }),
      ),
    });
    renderApp('/actualites/p1');
    const link = await screen.findByRole('link', { name: /Télécharger « note.pdf »/ });
    expect(link).toHaveAttribute('href', '/api/news/p1/attachments/a1');
    expect(screen.getByRole('img', { name: 'Image de la publication' })).toHaveAttribute(
      'src',
      '/api/news/p1/attachments/i1',
    );
  });
});
