import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ADMIN_MENU } from '../../test/fixtures';
import { TopBar } from './TopBar';

function setup(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <TopBar items={ADMIN_MENU} />
    </MemoryRouter>,
  );
}

describe('TopBar', () => {
  it('affiche 6 onglets actifs en bas (dont Administration), 8 en haut, avec les repères nommés', () => {
    setup();
    const principale = screen.getByRole('navigation', { name: 'Navigation principale' });
    const compl = screen.getByRole('navigation', { name: 'Modules complémentaires' });
    expect(within(principale).getAllByRole('link')).toHaveLength(6);
    expect(within(principale).getByRole('link', { name: 'Administration' })).toBeInTheDocument();
    expect(compl.children).toHaveLength(8);
  });

  it('marque la page courante avec aria-current', () => {
    setup('/outils');
    expect(screen.getByRole('link', { name: 'Outils informatiques' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Accueil' })).not.toHaveAttribute('aria-current');
  });

  it('les modules complémentaires sont désactivés et non navigables', () => {
    setup();
    expect(screen.queryByRole('link', { name: /Assistant documentaire/ })).not.toBeInTheDocument();
    expect(
      screen.getByText(/Assistant documentaire/).closest('[aria-disabled="true"]'),
    ).not.toBeNull();
  });

  it('le menu burger s’ouvre, puis se ferme avec Échap', async () => {
    const user = userEvent.setup();
    setup();
    const burger = screen.getByRole('button', { name: 'Menu' });
    expect(burger).toHaveAttribute('aria-expanded', 'false');
    await user.click(burger);
    expect(burger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('navigation', { name: 'Menu principal' })).toBeInTheDocument();
    expect(screen.getByText('MODULES COMPLÉMENTAIRES')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(burger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation', { name: 'Menu principal' })).not.toBeInTheDocument();
    expect(burger).toHaveFocus();
  });
});
