import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useCan, useOptionalProfile } from '../../core/auth/AuthContext';
import { LOGIN_PATH } from '../../core/auth/RequireAuth';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Catalog } from './Catalog';
import { Manage } from './Manage';
import { Requests } from './Requests';
import s from './tools.module.css';

const t = fr.tools;

/** Pages réservées : un visiteur (AD-11) est invité à se connecter ; un agent sans droit revient au catalogue. */
function Restricted({ children, need }: { children: JSX.Element; need?: string }) {
  const profile = useOptionalProfile();
  const allowed = useCan(need ?? 'tools.request');
  const location = useLocation();
  if (!profile) {
    return (
      <div className={ui.stack}>
        <p className={ui.notice}>{fr.login.loginRequired}</p>
        <div>
          <Link className={ui.btn} to={LOGIN_PATH} state={{ from: location.pathname }}>
            {fr.login.signIn}
          </Link>
        </div>
      </div>
    );
  }
  return allowed ? children : <Navigate to="/outils" replace />;
}

/** Page du module « Outils informatiques », chargée à la demande. */
export default function ToolsPage() {
  const profile = useOptionalProfile();
  const manage = useCan('tools.manage');
  return (
    <>
      {profile && (
        <nav className={s.subnav} aria-label={t.nav.label}>
          <NavLink to="/outils" end>
            {t.nav.catalog}
          </NavLink>
          <NavLink to="/outils/demandes">{t.nav.requests}</NavLink>
          {manage && <NavLink to="/outils/gestion">{t.nav.manage}</NavLink>}
        </nav>
      )}
      <Routes>
        <Route index element={<Catalog />} />
        <Route
          path="demandes"
          element={
            <Restricted>
              <Requests />
            </Restricted>
          }
        />
        <Route
          path="gestion"
          element={
            <Restricted need="tools.manage">
              <Manage />
            </Restricted>
          }
        />
        <Route path="*" element={<Navigate to="/outils" replace />} />
      </Routes>
    </>
  );
}
