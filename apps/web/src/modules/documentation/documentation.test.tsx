import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ADMIN_PROFILE } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';

const READER = { ...ADMIN_PROFILE, roles: ['agent'], permissions: ['documentation.read'] };
const MANAGER = {
  ...ADMIN_PROFILE,
  roles: ['agent', 'editor'],
  permissions: ['documentation.read', 'documentation.manage'],
};

const text = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  title: 'Organisation de la direction des routes',
  kind: 'decree',
  reference: 'Décret n° 2026-123',
  summary: 'Fixe l’organisation de la direction des routes.',
  signedOn: '2026-02-10',
  effectiveOn: '2026-03-01',
  status: 'in_force',
  publishedAt: '2026-03-01T09:00:00.000Z',
  updatedAt: '2026-03-01T09:00:00.000Z',
  file: { name: 'decret.pdf', extension: 'pdf', size: 20480 },
  ...over,
});
const detail = (over: Record<string, unknown> = {}) => ({
  ...text(),
  replaces: null,
  replacedBy: null,
  abilities: { manage: false },
  ...over,
});
const page = (items: unknown[]) => ({ items, total: items.length, page: 1, pageSize: 10 });

describe('Documentation', () => {
  it('un lecteur parcourt les textes : type, référence, statut ; pas de gestion', async () => {
    mockApi({
      ...signedIn(READER),
      'GET /documentation/texts': ok(
        page([
          text(),
          text({
            id: 'd2',
            title: 'Ancienne circulaire',
            kind: 'circular',
            status: 'repealed',
            reference: null,
          }),
        ]),
      ),
      'GET /documentation/years': ok({ items: [2026, 2019] }),
    });
    renderApp('/documentation');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Documentation' }),
    ).toBeInTheDocument();
    const link = await screen.findByRole('link', {
      name: /Organisation de la direction des routes/,
    });
    expect(link).toHaveAttribute('href', '/documentation/d1');
    expect(within(link).getByText('Décret')).toBeInTheDocument();
    expect(within(link).getByText('En vigueur')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ancienne circulaire/ })).toBeInTheDocument();
    expect(
      within(screen.getByRole('link', { name: /Ancienne circulaire/ })).getByText('Abrogé'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Documentation' })).not.toBeInTheDocument();
  });

  it('envoie la recherche et les filtres au serveur', async () => {
    const calls = mockApi({
      ...signedIn(READER),
      'GET /documentation/texts': ok(page([])),
      'GET /documentation/years': ok({ items: [2026] }),
    });
    const user = userEvent.setup();
    renderApp('/documentation');
    await user.type(
      await screen.findByRole('searchbox', { name: 'Rechercher un texte' }),
      'routes',
    );
    await user.selectOptions(screen.getByLabelText('Type'), 'decree');
    await user.click(screen.getByRole('button', { name: 'Rechercher' }));
    expect(await screen.findByText('Aucun texte ne correspond.')).toBeInTheDocument();
    const last = calls.filter((c) => c.path === '/documentation/texts').at(-1)!;
    expect(last.query.get('q')).toBe('routes');
    expect(last.query.get('kind')).toBe('decree');
  });

  it('un lecteur voit le détail, télécharge, et lit l’historique ; aucun bouton de gestion', async () => {
    mockApi({
      ...signedIn(READER),
      'GET /documentation/texts/d1': ok(
        detail({
          replaces: {
            id: 'd0',
            title: 'Ancien décret',
            reference: 'Décret n° 2019-9',
            status: 'repealed',
          },
        }),
      ),
    });
    renderApp('/documentation/d1');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Organisation de la direction des routes',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Télécharger : decret.pdf/ })).toHaveAttribute(
      'href',
      '/api/documentation/texts/d1/file',
    );
    expect(screen.getByRole('link', { name: /Ancien décret/ })).toHaveAttribute(
      'href',
      '/documentation/d0',
    );
    expect(screen.queryByRole('heading', { name: 'Gestion' })).not.toBeInTheDocument();
    expect(screen.queryByText('Téléchargements')).not.toBeInTheDocument();
  });

  it('un texte sans fichier disponible l’indique', async () => {
    mockApi({ ...signedIn(READER), 'GET /documentation/texts/d1': ok(detail({ file: null })) });
    renderApp('/documentation/d1');
    expect(await screen.findByText('Aucun fichier disponible pour le moment.')).toBeInTheDocument();
  });

  it('un lecteur est renvoyé de la création vers la liste', async () => {
    mockApi({
      ...signedIn(READER),
      'GET /documentation/texts': ok(page([])),
      'GET /documentation/years': ok({ items: [] }),
    });
    renderApp('/documentation/nouveau');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Documentation' }),
    ).toBeInTheDocument();
  });

  it('un responsable crée un texte : champs vérifiés, puis envoi du fichier', async () => {
    const calls = mockApi({
      ...signedIn(MANAGER),
      'GET /documentation/texts': ok(page([text({ id: 'd0', title: 'Ancien décret' })])),
      'POST /documentation/texts': () => ({
        status: 201,
        body: detail({ id: 'd9', status: 'draft' }),
      }),
      'GET /documentation/texts/d9': ok(
        detail({ id: 'd9', status: 'draft', abilities: { manage: true }, downloads: 0 }),
      ),
    });
    const user = userEvent.setup();
    renderApp('/documentation/nouveau');
    await screen.findByRole('heading', { level: 1, name: 'Nouveau texte' });
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findAllByText('Champ requis')).toHaveLength(2);
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await user.type(screen.getByLabelText('Titre'), 'Organisation de la direction');
    await user.selectOptions(screen.getByLabelText('Type'), 'circular');
    await user.type(screen.getByLabelText('Résumé'), 'Fixe l’organisation.');
    await user.type(screen.getByLabelText('Date d’entrée en vigueur'), '2026-03-01');
    await screen.findByRole('option', { name: /Ancien décret/ });
    await user.selectOptions(screen.getByLabelText('Remplace le texte'), 'd0');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByRole('heading', { name: 'Gestion' });
    expect(
      calls.find((c) => c.method === 'POST' && c.path === '/documentation/texts')!.body,
    ).toEqual({
      title: 'Organisation de la direction',
      kind: 'circular',
      reference: null,
      summary: 'Fixe l’organisation.',
      signedOn: null,
      effectiveOn: '2026-03-01',
      replacesId: 'd0',
    });
  });

  it('un responsable publie, abroge, remet en brouillon et supprime en deux temps', async () => {
    let current = detail({ status: 'draft', abilities: { manage: true }, downloads: 3 });
    const calls = mockApi({
      ...signedIn(MANAGER),
      'GET /documentation/texts/d1': () => ({ body: current }),
      'POST /documentation/texts/d1/publish': () => {
        current = { ...current, status: 'in_force' };
        return { body: current };
      },
      'POST /documentation/texts/d1/repeal': () => {
        current = { ...current, status: 'repealed' };
        return { body: current };
      },
      'POST /documentation/texts/d1/unpublish': () => {
        current = { ...current, status: 'draft' };
        return { body: current };
      },
      'DELETE /documentation/texts/d1': () => ({ status: 204 }),
      'GET /documentation/texts': ok(page([])),
      'GET /documentation/years': ok({ items: [] }),
    });
    const user = userEvent.setup();
    renderApp('/documentation/d1');
    await screen.findByRole('heading', { name: 'Gestion' });
    expect(screen.getByText('3')).toBeInTheDocument(); // téléchargements
    expect(screen.queryByRole('button', { name: 'Abroger' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Publier' }));
    expect(await screen.findByText('Texte publié.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Abroger' }));
    expect(await screen.findByText('Texte abrogé.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Remettre en brouillon' }));
    expect(await screen.findByText('Texte remis en brouillon.')).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Supprimer' }));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Brouillons' }),
    ).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
  });

  it('un responsable liste les brouillons avec la portée « all »', async () => {
    const calls = mockApi({
      ...signedIn(MANAGER),
      'GET /documentation/texts': ok(page([text({ status: 'draft' })])),
      'GET /documentation/years': ok({ items: [] }),
    });
    renderApp('/documentation/brouillons');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Brouillons' }),
    ).toBeInTheDocument();
    await screen.findByText('Brouillon');
    const list = calls.filter((c) => c.path === '/documentation/texts').at(-1)!;
    expect(list.query.get('scope')).toBe('all');
    expect(list.query.get('status')).toBe('draft');
  });
});
