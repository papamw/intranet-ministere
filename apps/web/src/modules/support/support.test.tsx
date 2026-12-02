import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ADMIN_PROFILE, HOME_DATA } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';

const AGENT = { ...ADMIN_PROFILE, roles: ['agent'], permissions: ['support.create'] };
const TECH = {
  ...ADMIN_PROFILE,
  roles: ['agent', 'editor'],
  permissions: ['support.create', 'support.manage'],
};
const person = (id: string, first: string, last: string) => ({
  id,
  firstName: first,
  lastName: last,
});

const summary = (over: Record<string, unknown> = {}) => ({
  id: 't1',
  reference: 'S-2026-0001',
  title: 'Imprimante du couloir',
  category: 'workstation',
  urgency: 'normal',
  status: 'new',
  requester: person('u-1', 'Awa', 'Diop'),
  assignee: null,
  createdAt: '2026-11-20T09:00:00.000Z',
  updatedAt: '2026-11-20T09:00:00.000Z',
  ...over,
});
const detail = (over: Record<string, unknown> = {}) => ({
  ...summary(),
  description: 'Elle ne répond plus depuis ce matin.',
  resolvedAt: null,
  closedAt: null,
  messages: [],
  attachments: [],
  abilities: { reply: true, close: true, manage: false },
  ...over,
});

describe('Support informatique', () => {
  it('un agent voit ses demandes, « Nouvelle demande », et pas « Toutes les demandes »', async () => {
    mockApi({
      ...signedIn(AGENT),
      'GET /support/tickets': ok({ items: [summary()], total: 1, page: 1, pageSize: 10 }),
    });
    renderApp('/support');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mes demandes' }),
    ).toBeInTheDocument();
    const link = await screen.findByRole('link', { name: /S-2026-0001/ });
    expect(link).toHaveAttribute('href', '/support/t1');
    expect(within(link).getByText('Nouvelle')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Support informatique' });
    expect(within(nav).getByRole('link', { name: 'Nouvelle demande' })).toBeInTheDocument();
    expect(
      within(nav).queryByRole('link', { name: 'Toutes les demandes' }),
    ).not.toBeInTheDocument();
  });

  it('un agent est renvoyé de « toutes les demandes » vers ses demandes', async () => {
    mockApi({
      ...signedIn(AGENT),
      'GET /support/tickets': ok({ items: [], total: 0, page: 1, pageSize: 10 }),
    });
    renderApp('/support/toutes');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Mes demandes' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Vous n’avez aucune demande.')).toBeInTheDocument();
  });

  it('un technicien filtre toutes les demandes par attribution', async () => {
    const calls = mockApi({
      ...signedIn(TECH),
      'GET /support/tickets': ok({
        items: [summary({ urgency: 'high', requester: person('u-9', 'Moussa', 'Fall') })],
        total: 1,
        page: 1,
        pageSize: 10,
      }),
    });
    renderApp('/support/toutes?attribution=none');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Toutes les demandes' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Moussa Fall/)).toBeInTheDocument();
    expect(screen.getByText(/Urgence : haute/)).toBeInTheDocument();
    const list = calls.filter((c) => c.path === '/support/tickets').at(-1)!;
    expect(list.query.get('scope')).toBe('all');
    expect(list.query.get('assignee')).toBe('none');
  });

  it('crée une demande : champs vérifiés, puis envoi et ouverture de la demande', async () => {
    const calls = mockApi({
      ...signedIn(AGENT),
      'POST /support/tickets': () => ({ status: 201, body: detail() }),
      'GET /support/tickets/t1': ok(detail()),
    });
    const user = userEvent.setup();
    renderApp('/support/nouvelle');
    await screen.findByRole('heading', { level: 1, name: 'Nouvelle demande' });
    await user.click(screen.getByRole('button', { name: 'Envoyer la demande' }));
    expect(await screen.findAllByText('Champ requis')).toHaveLength(2);
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await user.type(screen.getByLabelText('Objet'), 'Imprimante du couloir');
    await user.selectOptions(screen.getByLabelText('Urgence'), 'high');
    await user.type(screen.getByLabelText('Description'), 'Elle ne répond plus.');
    await user.click(screen.getByRole('button', { name: 'Envoyer la demande' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: /S-2026-0001/ }),
    ).toBeInTheDocument();
    const post = calls.find((c) => c.method === 'POST' && c.path === '/support/tickets')!;
    expect(post.body).toEqual({
      title: 'Imprimante du couloir',
      category: 'workstation',
      urgency: 'high',
      description: 'Elle ne répond plus.',
    });
  });

  it('le demandeur lit les échanges, répond et ferme sa demande ; pas de bloc technicien', async () => {
    const calls = mockApi({
      ...signedIn(AGENT),
      'GET /support/tickets/t1': ok(
        detail({
          status: 'in_progress',
          messages: [
            {
              id: 'm1',
              author: person('u-2', 'Technicien', 'DSSI'),
              body: 'Nous regardons.',
              internal: false,
              createdAt: '2026-11-20T10:00:00.000Z',
            },
          ],
          attachments: [
            { id: 'a1', name: 'erreur.png', extension: 'png', size: 2048, scanStatus: 'clean' },
            { id: 'a2', name: 'log.txt', extension: 'txt', size: 10, scanStatus: 'pending' },
          ],
        }),
      ),
      'POST /support/tickets/t1/messages': () => ({ status: 201, body: detail() }),
      'POST /support/tickets/t1/status': () => ({ body: detail({ status: 'closed' }) }),
    });
    const user = userEvent.setup();
    renderApp('/support/t1');
    expect(await screen.findByText('Nous regardons.')).toBeInTheDocument();
    // Seul un fichier analysé est un lien de téléchargement.
    expect(screen.getByRole('link', { name: 'erreur.png' })).toHaveAttribute(
      'href',
      '/api/support/tickets/t1/attachments/a1',
    );
    expect(screen.queryByRole('link', { name: 'log.txt' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Traitement' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Note interne/)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Votre message'), 'Merci.');
    await user.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(await screen.findByText('Message envoyé.')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/support/tickets/t1/messages')!.body).toEqual({
      body: 'Merci.',
      internal: false,
    });

    await user.click(screen.getByRole('button', { name: 'Fermer ma demande' }));
    expect(await screen.findByText('Demande fermée.')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/support/tickets/t1/status')!.body).toEqual({
      status: 'closed',
    });
  });

  it('un technicien change le statut, attribue la demande et écrit une note interne', async () => {
    const calls = mockApi({
      ...signedIn(TECH),
      'GET /support/tickets/t1': ok(
        detail({
          requester: person('u-9', 'Moussa', 'Fall'),
          abilities: { reply: true, close: true, manage: true },
          messages: [
            {
              id: 'm1',
              author: person('u-1', 'Awa', 'Diop'),
              body: 'Disque probablement HS.',
              internal: true,
              createdAt: '2026-11-20T10:00:00.000Z',
            },
          ],
        }),
      ),
      'GET /support/assignees': ok({
        items: [person('u-1', 'Awa', 'Diop'), person('u-2', 'Ali', 'Ba')],
      }),
      'POST /support/tickets/t1/status': () => ({ body: detail() }),
      'POST /support/tickets/t1/assign': () => ({ body: detail() }),
      'POST /support/tickets/t1/messages': () => ({ status: 201, body: detail() }),
    });
    const user = userEvent.setup();
    renderApp('/support/t1');
    expect(await screen.findByRole('heading', { name: 'Traitement' })).toBeInTheDocument();
    expect(screen.getByText('Note interne')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Changer le statut'), 'resolved');
    await user.click(screen.getByRole('button', { name: 'Appliquer le statut' }));
    expect(await screen.findByText('Statut mis à jour.')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/support/tickets/t1/status')!.body).toEqual({
      status: 'resolved',
    });

    await screen.findByRole('option', { name: 'Ali Ba' });
    await user.selectOptions(screen.getByLabelText('Attribuer à'), 'u-2');
    await user.click(screen.getByRole('button', { name: 'Attribuer' }));
    expect(await screen.findByText('Attribution enregistrée.')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/support/tickets/t1/assign')!.body).toEqual({
      assigneeId: 'u-2',
    });

    await user.type(screen.getByLabelText('Votre message'), 'Remplacer le disque.');
    await user.click(screen.getByLabelText('Note interne (invisible du demandeur)'));
    await user.click(screen.getByRole('button', { name: 'Envoyer' }));
    await screen.findByText('Message envoyé.');
    expect(calls.find((c) => c.path === '/support/tickets/t1/messages')!.body).toEqual({
      body: 'Remplacer le disque.',
      internal: true,
    });
  });

  it('affiche « Mes demandes en cours » à l’accueil', async () => {
    mockApi({
      ...signedIn(AGENT),
      'GET /home': ok({
        ...HOME_DATA,
        blocks: [
          {
            id: 'support.my-requests',
            module: 'support',
            title: 'Mes demandes en cours',
            column: 'side',
            order: 30,
            data: {
              count: 2,
              items: [
                {
                  id: 't1',
                  reference: 'S-2026-0001',
                  title: 'Imprimante du couloir',
                  status: 'in_progress',
                  updatedAt: '2026-11-20T09:00:00.000Z',
                },
              ],
            },
          },
        ],
      }),
    });
    renderApp('/');
    expect(await screen.findByText('2 demandes en cours')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /S-2026-0001 — Imprimante/ })).toHaveAttribute(
      'href',
      '/support/t1',
    );
  });
});
