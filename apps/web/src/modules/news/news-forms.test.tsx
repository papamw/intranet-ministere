import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../../core/api/client';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';
import { CATEGORIES, CONTRIBUTOR, EDITOR, MANAGER, detail } from './fixtures';

// L'éditeur ProseMirror a besoin d'une vraie mise en page : on le remplace par un champ simple pour tester le formulaire.
// Son comportement réel (barre d'outils, assainissement) est vérifié par les tests de bout en bout dans un vrai navigateur.
vi.mock('./RichTextEditor', () => ({
  default: ({
    id,
    value,
    label,
    onChange,
    error,
  }: {
    id: string;
    value: string;
    label: string;
    onChange(html: string): void;
    error?: string;
  }) => (
    <div>
      <textarea
        id={id}
        aria-label={label}
        defaultValue={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && <span>{error}</span>}
    </div>
  ),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(undefined);
});

const base = (profile = CONTRIBUTOR) => ({
  ...signedIn(profile),
  'GET /news/categories': ok(CATEGORIES),
});

describe('Actualités — rédaction (EF-22)', () => {
  it('vérifie le titre et le texte avant d’appeler le serveur', async () => {
    const calls = mockApi(base());
    const user = userEvent.setup();
    renderApp('/actualites/nouvelle');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Nouvelle publication' }),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Enregistrer le brouillon' }));
    expect(screen.getAllByText('Champ requis').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText('Titre')).toHaveAttribute('aria-invalid', 'true');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('enregistre un brouillon puis ouvre la page de lecture avec un message annoncé', async () => {
    const calls = mockApi({
      ...base(),
      'POST /news': () => ({
        status: 201,
        body: detail('n1', { status: 'draft' }, { edit: true, submit: true }),
      }),
      'GET /news/n1': ok(
        detail('n1', { status: 'draft', title: 'Mon titre' }, { edit: true, submit: true }),
      ),
    });
    const user = userEvent.setup();
    renderApp('/actualites/nouvelle');
    await user.type(await screen.findByLabelText('Titre'), 'Mon titre');
    await user.type(screen.getByLabelText('Texte de la publication'), '<p>Contenu</p>');
    await user.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Mon titre' })).toBeInTheDocument();
    expect(screen.getByText('Brouillon enregistré.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      title: 'Mon titre',
      body: '<p>Contenu</p>',
      categoryId: 'c-1',
      expiresAt: null,
    });
  });

  it('« Enregistrer et soumettre » enregistre puis soumet à validation', async () => {
    const calls = mockApi({
      ...base(),
      'POST /news': () => ({ status: 201, body: detail('n1', { status: 'draft' }) }),
      'POST /news/n1/submit': ok(detail('n1', { status: 'submitted' })),
      'GET /news/n1': ok(detail('n1', { status: 'submitted' }, { withdraw: true })),
    });
    const user = userEvent.setup();
    renderApp('/actualites/nouvelle');
    await user.type(await screen.findByLabelText('Titre'), 'Note du jour');
    await user.type(screen.getByLabelText('Texte de la publication'), '<p>x</p>');
    await user.selectOptions(screen.getByLabelText('Catégorie'), 'c-2');
    await user.type(screen.getByLabelText(/Date de fin/), '2031-05-01');
    await user.click(
      screen.getByRole('button', { name: 'Enregistrer et soumettre pour validation' }),
    );
    expect(await screen.findByText('Publication soumise à validation.')).toBeInTheDocument();
    expect(calls.map((c) => `${c.method} ${c.path}`).filter((k) => k.startsWith('POST'))).toEqual([
      'POST /news',
      'POST /news/n1/submit',
    ]);
    const body = calls.find((c) => c.path === '/news')!.body as {
      categoryId: string;
      expiresAt: string;
    };
    expect(body.categoryId).toBe('c-2');
    expect(new Date(body.expiresAt).getFullYear()).toBe(2031);
  });

  it('une catégorie numérotée est signalée', async () => {
    mockApi(base());
    renderApp('/actualites/nouvelle');
    expect(await screen.findByText(/Cette catégorie est numérotée/)).toBeInTheDocument(); // « Notes de service » est la première
    await userEvent.setup().selectOptions(screen.getByLabelText('Catégorie'), 'c-2');
    expect(screen.queryByText(/Cette catégorie est numérotée/)).not.toBeInTheDocument();
  });

  it('montre les erreurs du serveur champ par champ', async () => {
    mockApi({
      ...base(),
      'POST /news': () => ({
        status: 400,
        body: {
          message: 'Données invalides',
          errors: [{ field: 'title', message: 'Titre trop court (3 caractères au moins)' }],
        },
      }),
    });
    const user = userEvent.setup();
    renderApp('/actualites/nouvelle');
    await user.type(await screen.findByLabelText('Titre'), 'abc');
    await user.type(screen.getByLabelText('Texte de la publication'), '<p>x</p>');
    await user.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));
    const field = await screen.findByLabelText('Titre');
    expect(field).toHaveAccessibleDescription('Titre trop court (3 caractères au moins)');
  });

  it('modifie une publication existante : formulaire prérempli, PATCH', async () => {
    const calls = mockApi({
      ...base(EDITOR),
      'GET /news/p1': ok(
        detail(
          'p1',
          {
            status: 'submitted',
            title: 'Titre existant',
            body: '<p>Corps existant</p>',
            category: { id: 'c-2', name: 'Informatique', numbered: false },
          },
          { edit: true },
        ),
      ),
      'PATCH /news/p1': ok(detail('p1', { title: 'Titre revu' })),
    });
    const user = userEvent.setup();
    renderApp('/actualites/p1/modifier');
    const title = await screen.findByLabelText('Titre');
    expect(title).toHaveValue('Titre existant');
    expect(screen.getByLabelText('Texte de la publication')).toHaveValue('<p>Corps existant</p>');
    expect(screen.getByLabelText('Catégorie')).toHaveValue('c-2');
    await user.clear(title);
    await user.type(title, 'Titre revu');
    await user.click(screen.getByRole('button', { name: 'Enregistrer le brouillon' }));
    expect(await screen.findByText('Brouillon enregistré.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')!.body).toMatchObject({
      title: 'Titre revu',
      categoryId: 'c-2',
    });
  });

  it('à la création, demande d’enregistrer le brouillon avant de joindre des fichiers', async () => {
    mockApi(base());
    renderApp('/actualites/nouvelle');
    expect(await screen.findByText(/Enregistrez d’abord le brouillon/)).toBeInTheDocument();
  });

  it('affiche l’image et les pièces jointes d’une publication, avec leur état d’analyse, et permet de les retirer', async () => {
    const calls = mockApi({
      ...base(),
      'GET /news/p1': ok(
        detail(
          'p1',
          {
            status: 'draft',
            image: {
              id: 'i1',
              role: 'image',
              name: 'une.png',
              extension: 'png',
              size: 2048,
              scanStatus: 'clean',
            },
            attachments: [
              {
                id: 'a1',
                role: 'attachment',
                name: 'budget.pdf',
                extension: 'pdf',
                size: 1_500_000,
                scanStatus: 'pending',
              },
            ],
          },
          { edit: true },
        ),
      ),
      'DELETE /news/p1/attachments/a1': () => ({ status: 204 }),
    });
    const user = userEvent.setup();
    renderApp('/actualites/p1/modifier');
    expect(await screen.findByText('budget.pdf')).toBeInTheDocument();
    expect(screen.getByText('Analyse en cours')).toBeInTheDocument();
    expect(screen.getByText('une.png')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retirer « budget.pdf »' }));
    expect(await screen.findByText('« budget.pdf » retiré.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE' && c.path === '/news/p1/attachments/a1')).toBe(
      true,
    );
    expect(screen.queryByText('Analyse en cours')).not.toBeInTheDocument();
  });
});

describe('Actualités — agenda (EF-13)', () => {
  const EVENTS = {
    items: [
      {
        id: 'e1',
        title: 'Comité de pilotage',
        date: '2026-11-06',
        time: '10:00',
        location: 'Salle A',
      },
      { id: 'e2', title: 'Réunion des directeurs', date: '2026-11-10', time: null, location: null },
    ],
  };
  const agenda = () => ({ ...base(EDITOR), 'GET /news/events': ok(EVENTS) });

  it('liste les événements à venir dans un tableau accessible', async () => {
    mockApi(agenda());
    renderApp('/actualites/agenda');
    expect(await screen.findByRole('heading', { level: 1, name: 'Agenda' })).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Événements à venir' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByText('06/11/2026')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Salle A')).toBeInTheDocument();
    expect(within(rows[1]!).getAllByText('—').length).toBe(2);
  });

  it('ajoute un événement (validation puis envoi)', async () => {
    const calls = mockApi({
      ...agenda(),
      'POST /news/events': () => ({ status: 201, body: EVENTS.items[0] }),
    });
    const user = userEvent.setup();
    renderApp('/actualites/agenda');
    await user.click(await screen.findByRole('button', { name: 'Ajouter un événement' }));
    const form = screen.getByRole('form', { name: 'Ajouter un événement' });
    await user.click(within(form).getByRole('button', { name: 'Enregistrer' }));
    expect(within(form).getAllByText('Champ requis')).toHaveLength(2);

    await user.type(within(form).getByLabelText('Intitulé'), 'Atelier cybersécurité');
    await user.type(within(form).getByLabelText('Date'), '2026-12-01');
    await user.type(within(form).getByLabelText(/Heure/), '14:30');
    await user.type(within(form).getByLabelText(/Lieu/), 'Salle de formation');
    await user.click(within(form).getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Événement enregistré.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      title: 'Atelier cybersécurité',
      date: '2026-12-01',
      time: '14:30',
      location: 'Salle de formation',
    });
  });

  it('modifie un événement, et supprime en deux temps', async () => {
    const calls = mockApi({
      ...agenda(),
      'PATCH /news/events/e1': ok(EVENTS.items[0]),
      'DELETE /news/events/e2': () => ({ status: 204 }),
    });
    const user = userEvent.setup();
    renderApp('/actualites/agenda');
    await user.click(await screen.findByRole('button', { name: 'Modifier : Comité de pilotage' }));
    const form = screen.getByRole('form', { name: 'Modifier' });
    expect(within(form).getByLabelText('Intitulé')).toHaveValue('Comité de pilotage');
    await user.clear(within(form).getByLabelText(/Lieu/));
    await user.type(within(form).getByLabelText(/Lieu/), 'Salle B');
    await user.click(within(form).getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Événement enregistré.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')!.body).toMatchObject({ location: 'Salle B' });

    await user.click(screen.getByRole('button', { name: 'Supprimer : Réunion des directeurs' }));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    expect(await screen.findByText('Événement supprimé.')).toBeInTheDocument();
  });
});

describe('Actualités — catégories (EF-20)', () => {
  const cats = () => ({ ...base(MANAGER) });

  it('liste les catégories avec leur numérotation et le nombre de publications', async () => {
    mockApi(cats());
    renderApp('/actualites/categories');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Catégories' }),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Catégories d’actualités' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByText('Notes de service')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Oui')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('3')).toBeInTheDocument();
  });

  it('une catégorie utilisée ne peut pas être supprimée, et le dit', async () => {
    mockApi(cats());
    renderApp('/actualites/categories');
    const used = await screen.findByRole('button', { name: 'Supprimer : Notes de service' });
    expect(used).toBeDisabled();
    expect(used).toHaveAccessibleDescription(/Contient des publications/);
    expect(screen.getByRole('button', { name: 'Supprimer : Informatique' })).toBeEnabled();
  });

  it('crée une catégorie numérotée, puis supprime une catégorie vide en deux temps', async () => {
    const calls = mockApi({
      ...cats(),
      'POST /news/categories': () => ({ status: 201, body: {} }),
      'DELETE /news/categories/c-2': () => ({ status: 204 }),
    });
    const user = userEvent.setup();
    renderApp('/actualites/categories');
    await user.click(await screen.findByRole('button', { name: 'Ajouter une catégorie' }));
    const form = screen.getByRole('form', { name: 'Ajouter une catégorie' });
    await user.type(within(form).getByLabelText('Nom'), 'Circulaires');
    await user.click(within(form).getByRole('checkbox', { name: /Numérotée/ }));
    await user.click(within(form).getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Catégorie enregistrée.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      name: 'Circulaires',
      sortOrder: 100,
      numbered: true,
    });

    await user.click(screen.getByRole('button', { name: 'Supprimer : Informatique' }));
    await user.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    expect(await screen.findByText('Catégorie supprimée.')).toBeInTheDocument();
  });

  it('affiche le doublon refusé par le serveur', async () => {
    mockApi({
      ...cats(),
      'POST /news/categories': () => ({
        status: 409,
        body: { message: 'Une catégorie porte déjà ce nom.' },
      }),
    });
    const user = userEvent.setup();
    renderApp('/actualites/categories');
    await user.click(await screen.findByRole('button', { name: 'Ajouter une catégorie' }));
    const form = screen.getByRole('form', { name: 'Ajouter une catégorie' });
    await user.type(within(form).getByLabelText('Nom'), 'Informatique');
    await user.click(within(form).getByRole('button', { name: 'Enregistrer' }));
    expect(await within(form).findByText('Une catégorie porte déjà ce nom.')).toBeInTheDocument();
  });
});
