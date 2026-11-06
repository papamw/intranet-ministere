import { fr } from '../../i18n/fr';
import { MenuContext } from '../nav/MenuContext';
import { ModuleRoutes } from '../nav/ModuleRoutes';
import { useMenu } from '../nav/useMenu';
import { Toolbar } from './Toolbar';
import { TopBar } from './TopBar';
import s from './Layout.module.css';

export function Layout() {
  const { state, retry, reload } = useMenu();
  const items = state.status === 'ready' ? state.items : [];
  return (
    <>
      <a className={s.skip} href="#contenu">
        Aller au contenu
      </a>
      <TopBar items={items} />
      <div className={s.body}>
        <Toolbar />
        <main id="contenu" className={s.main} tabIndex={-1}>
          {state.status === 'loading' && <p role="status">{fr.nav.menuLoading}</p>}
          {state.status === 'error' && (
            <div role="alert">
              <p>{fr.nav.menuError}</p>
              <button type="button" onClick={retry}>
                {fr.nav.retry}
              </button>
            </div>
          )}
          {state.status === 'ready' && (
            <MenuContext.Provider value={{ reload }}>
              <ModuleRoutes items={items} />
            </MenuContext.Provider>
          )}
        </main>
        <footer className={s.footer}>
          Ministère des Infrastructures, des Transports Terrestres et Aériens · DSSI
        </footer>
      </div>
    </>
  );
}
