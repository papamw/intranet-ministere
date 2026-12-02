import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useCan, useOptionalProfile } from '../../core/auth/AuthContext';
import { LOGIN_PATH } from '../../core/auth/RequireAuth';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { FileView } from './FileView';
import { Library } from './Library';
import { MyFiles } from './MyFiles';
import s from './documents.module.css';
import { TrashView } from './TrashView';

const t = fr.documents;

/** Pages réservées aux agents connectés : un visiteur (AD-11) est invité à se connecter. */
function ForAgents({ children }: { children: JSX.Element }) {
  const profile = useOptionalProfile();
  const location = useLocation();
  if (profile) return children;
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

/** Page du module « Partage de données », chargée à la demande. */
export default function DocumentsPage() {
  const profile = useOptionalProfile();
  const canUpload = useCan('documents.upload');

  return (
    <>
      {profile && (
        <nav className={s.subnav} aria-label={t.nav.label}>
          <NavLink to="/documents" end>
            {t.nav.library}
          </NavLink>
          <NavLink to="/documents/mes-fichiers">{t.nav.mine}</NavLink>
          {canUpload && <NavLink to="/documents/corbeille">{t.nav.trash}</NavLink>}
        </nav>
      )}
      <Routes>
        <Route index element={<Library />} />
        <Route path="espaces/:spaceId" element={<Library />} />
        <Route path="fichiers/:id" element={<FileView />} />
        <Route
          path="mes-fichiers"
          element={
            <ForAgents>
              <MyFiles />
            </ForAgents>
          }
        />
        <Route
          path="corbeille"
          element={
            <ForAgents>
              <TrashView />
            </ForAgents>
          }
        />
        <Route path="*" element={<Navigate to="/documents" replace />} />
      </Routes>
    </>
  );
}
