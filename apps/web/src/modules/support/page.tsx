import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useCan } from '../../core/auth/AuthContext';
import { fr } from '../../i18n/fr';
import { NewTicket } from './NewTicket';
import s from './support.module.css';
import { TicketDetailPage } from './TicketDetailPage';
import { TicketList } from './TicketList';

/** Page du module « Support informatique », chargée à la demande. Réservée aux agents connectés. */
export default function SupportPage() {
  const canCreate = useCan('support.create');
  const canManage = useCan('support.manage');
  const n = fr.support.nav;

  return (
    <>
      <nav className={s.subnav} aria-label={n.label}>
        <NavLink to="/support" end>
          {n.mine}
        </NavLink>
        {canCreate && <NavLink to="/support/nouvelle">{n.create}</NavLink>}
        {canManage && <NavLink to="/support/toutes">{n.all}</NavLink>}
      </nav>
      <Routes>
        <Route index element={<TicketList scope="mine" />} />
        <Route
          path="nouvelle"
          element={canCreate ? <NewTicket /> : <Navigate to="/support" replace />}
        />
        <Route
          path="toutes"
          element={canManage ? <TicketList scope="all" /> : <Navigate to="/support" replace />}
        />
        <Route path=":id" element={<TicketDetailPage />} />
        <Route path="*" element={<Navigate to="/support" replace />} />
      </Routes>
    </>
  );
}
