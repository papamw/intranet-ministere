import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../../core/api/client';
import { HOME_DATA } from '../../test/fixtures';
import { mockApi } from '../../test/mockApi';
import { ok, renderApp, signedIn } from '../../test/render';

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(undefined);
});

describe('page d’accueil (EF-10 à EF-14)', () => {
  it('salue l’utilisateur, affiche la date du jour et le bouton « Publier une actualité »', async () => {
    mockApi(signedIn());
    renderApp('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bonjour, Awa' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/L’essentiel de votre ministère aujourd’hui\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Publier une actualité' })).toHaveAttribute(
      'href',
      '/actualites/nouvelle',
    );
  });

  it('sans action déclarée, pas de bouton de publication', async () => {
    mockApi({ ...signedIn(), 'GET /home': ok({ ...HOME_DATA, actions: [] }) });
    renderApp('/');
    await screen.findByRole('heading', { level: 1, name: 'Bonjour, Awa' });
    expect(screen.queryByRole('link', { name: 'Publier une actualité' })).not.toBeInTheDocument();
  });

  it('« À la une » : l’annonce épinglée, au-dessus des accès rapides, avec référence et lien de lecture', async () => {
    mockApi(signedIn());
    renderApp('/');
    const hero = await screen.findByRole('region', {
      name: /N° 12\/2026 : Mise à jour de la politique/,
    });
    expect(within(hero).getByText('À LA UNE')).toBeInTheDocument();
    expect(
      within(hero).getByText(/Notes de service · 04\/11\/2026 · Moussa Fall/),
    ).toBeInTheDocument();
    expect(within(hero).getByRole('link', { name: /Lire/ })).toHaveAttribute(
      'href',
      '/actualites/p-1',
    );
    const order = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(order.indexOf('Accès rapides')).toBeGreaterThan(
      order.findIndex((t) => t?.includes('N° 12/2026')),
    );
  });

  it('« Accès rapides » : une carte par page, avec sa description', async () => {
    mockApi(signedIn());
    renderApp('/');
    const section = await screen.findByRole('region', { name: 'Accès rapides' });
    const links = within(section).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/actualites', '/outils']);
    expect(within(links[0]!).getByText('Actualités et annonces')).toBeInTheDocument();
    expect(
      within(links[0]!).getByText('Publication et validation des communications internes.'),
    ).toBeInTheDocument();
  });

  it('« Actualités récentes » et « Agenda » : contenus, dates jj/mm/aaaa, pastille de jour', async () => {
    mockApi(signedIn());
    renderApp('/');
    const recent = await screen.findByRole('region', { name: 'Actualités récentes' });
    expect(
      within(recent).getByRole('link', { name: /Calendrier de la campagne d’évaluation/ }),
    ).toHaveAttribute('href', '/actualites/p-2');
    expect(within(recent).getByText(/03\/11\/2026 · Moussa Fall/)).toBeInTheDocument();
    expect(within(recent).getByRole('link', { name: 'Tout voir' })).toHaveAttribute(
      'href',
      '/actualites',
    );

    const agenda = screen.getByRole('region', { name: 'Agenda' });
    expect(
      within(agenda).getByText('Comité de pilotage du système d’information'),
    ).toBeInTheDocument();
    expect(within(agenda).getByText(/06\/11\/2026 · 10:00 · Salle A/)).toBeInTheDocument();
    expect(within(agenda).getByText('NOV')).toBeInTheDocument();
  });

  it('messages vides quand il n’y a rien à afficher ; pas de bloc « À la une » sans annonce épinglée', async () => {
    const blocks = HOME_DATA.blocks.map((b) =>
      b.id === 'news.pinned'
        ? { ...b, data: null }
        : b.id === 'news.recent-news' || b.id === 'news.agenda'
          ? { ...b, data: [] }
          : b,
    );
    mockApi({ ...signedIn(), 'GET /home': ok({ ...HOME_DATA, blocks }) });
    renderApp('/');
    expect(await screen.findByText('Aucune actualité pour le moment.')).toBeInTheDocument();
    expect(screen.getByText('Aucun événement à venir.')).toBeInTheDocument();
    expect(screen.queryByText('À LA UNE')).not.toBeInTheDocument();
  });

  it('un module désactivé n’envoie plus ses blocs : ils disparaissent (EF-14)', async () => {
    mockApi({
      ...signedIn(),
      'GET /home': ok({ ...HOME_DATA, actions: [], quickLinks: [], blocks: [] }),
    });
    renderApp('/');
    await screen.findByRole('heading', { level: 1, name: 'Bonjour, Awa' });
    expect(screen.queryByRole('region', { name: 'Actualités récentes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Accès rapides' })).not.toBeInTheDocument();
  });

  it('un bloc en erreur est signalé sans casser le reste de la page', async () => {
    const blocks = HOME_DATA.blocks.map((b) =>
      b.id === 'news.agenda'
        ? {
            id: b.id,
            module: b.module,
            title: b.title,
            order: b.order,
            column: b.column,
            error: true,
          }
        : b,
    );
    mockApi({ ...signedIn(), 'GET /home': ok({ ...HOME_DATA, blocks }) });
    renderApp('/');
    const broken = await screen.findByRole('region', { name: 'Agenda' });
    expect(within(broken).getByRole('alert')).toHaveTextContent('Ce bloc n’a pas pu être chargé.');
    expect(screen.getByRole('region', { name: 'Actualités récentes' })).toBeInTheDocument();
  });

  it('propose de réessayer quand l’accueil ne se charge pas', async () => {
    let n = 0;
    mockApi({
      ...signedIn(),
      'GET /home': () => (++n === 1 ? { status: 500, body: {} } : { body: HOME_DATA }),
    });
    const user = userEvent.setup();
    renderApp('/');
    expect(
      await screen.findByText('La page d’accueil n’a pas pu être chargée.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bonjour, Awa' }),
    ).toBeInTheDocument();
  });
});
