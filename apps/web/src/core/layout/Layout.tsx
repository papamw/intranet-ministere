import { fr } from '../../i18n/fr';
import { useOptionalProfile } from '../auth/AuthContext';
import { useBranding } from '../branding/useBranding';
import { MenuContext } from '../nav/MenuContext';
import { ModuleRoutes } from '../nav/ModuleRoutes';
import { useMenu } from '../nav/useMenu';
import { Toolbar } from './Toolbar';
import { TopBar } from './TopBar';
import s from './Layout.module.css';

export function Layout() {
  // Connexion ou déconnexion : le menu est relu et la page rechargée avec les nouveaux droits (AD-11).
  const identity = useOptionalProfile()?.id ?? 'visiteur';
  const { state, retry, reload } = useMenu(identity);
  const branding = useBranding();
  const items = state.status === 'ready' ? state.items : [];
  return (
    <>
      <a className={s.skip} href="#contenu">
        Aller au contenu
      </a>
      <TopBar items={items} logoSrc={branding.logoUrl} />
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
              <ModuleRoutes key={identity} items={items} />
            </MenuContext.Provider>
          )}
        </main>
        <footer className={s.footer}>
          {branding.name ?? 'Ministère des Infrastructures, des Transports Terrestres et Aériens'} ·
          DSSI
        </footer>
      </div>
    </>
  );
}
