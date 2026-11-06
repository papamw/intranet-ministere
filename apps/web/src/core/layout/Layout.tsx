import { Outlet } from 'react-router-dom';
import { TopBar } from './TopBar';
import { Toolbar } from './Toolbar';
import s from './Layout.module.css';

export function Layout() {
  return (
    <>
      <a className={s.skip} href="#contenu">
        Aller au contenu
      </a>
      <TopBar />
      <div className={s.body}>
        <Toolbar />
        <main id="contenu" className={s.main} tabIndex={-1}>
          <Outlet />
        </main>
        <footer className={s.footer}>
          Ministère des Infrastructures, des Transports Terrestres et Aériens · DSSI
        </footer>
      </div>
    </>
  );
}
