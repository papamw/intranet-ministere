import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useCan } from '../../core/auth/AuthContext';
import { fr } from '../../i18n/fr';
import s from './documentation.module.css';
import { TextDetailPage } from './TextDetailPage';
import { TextForm } from './TextForm';
import { TextList } from './TextList';

/** Page du module « Documentation », chargée à la demande. Réservée aux agents connectés. */
export default function DocumentationPage() {
  const canManage = useCan('documentation.manage');
  const n = fr.documentation.nav;
  const guard = (el: JSX.Element) => (canManage ? el : <Navigate to="/documentation" replace />);

  return (
    <>
      {canManage && (
        <nav className={s.subnav} aria-label={n.label}>
          <NavLink to="/documentation" end>
            {n.all}
          </NavLink>
          <NavLink to="/documentation/brouillons">{n.drafts}</NavLink>
          <NavLink to="/documentation/nouveau">{n.create}</NavLink>
        </nav>
      )}
      <Routes>
        <Route index element={<TextList />} />
        <Route path="brouillons" element={guard(<TextList drafts />)} />
        <Route path="nouveau" element={guard(<TextForm />)} />
        <Route path=":id" element={<TextDetailPage />} />
        <Route path=":id/modifier" element={guard(<TextForm />)} />
        <Route path="*" element={<Navigate to="/documentation" replace />} />
      </Routes>
    </>
  );
}
