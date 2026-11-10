import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useCan, useOptionalProfile } from '../../core/auth/AuthContext';
import { LOGIN_PATH } from '../../core/auth/RequireAuth';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Directory } from './Directory';
import { Manage } from './Manage';
import { Ideas } from './Ideas';
import s from './applications.module.css';

const t = fr.applications;

/** Pages réservées : un visiteur (AD-11) est invité à se connecter ; un agent sans droit revient à la liste des applications. */
function Restricted({ children, need }: { children: JSX.Element; need?: string }) {
  const profile = useOptionalProfile();
  const allowed = useCan(need ?? 'applications.suggest');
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
  return allowed ? children : <Navigate to="/applications" replace />;
}

/** Page du module « Applications DSSI », chargée à la demande. */
export default function ApplicationsPage() {
  const profile = useOptionalProfile();
  const manage = useCan('applications.manage');
  return (
    <>
      {profile && (
        <nav className={s.subnav} aria-label={t.nav.label}>
          <NavLink to="/applications" end>
            {t.nav.directory}
          </NavLink>
          <NavLink to="/applications/idees">{t.nav.ideas}</NavLink>
          {manage && <NavLink to="/applications/gestion">{t.nav.manage}</NavLink>}
        </nav>
      )}
      <Routes>
        <Route index element={<Directory />} />
        <Route
          path="idees"
          element={
            <Restricted>
              <Ideas />
            </Restricted>
          }
        />
        <Route
          path="gestion"
          element={
            <Restricted need="applications.manage">
              <Manage />
            </Restricted>
          }
        />
        <Route path="*" element={<Navigate to="/applications" replace />} />
      </Routes>
    </>
  );
}
