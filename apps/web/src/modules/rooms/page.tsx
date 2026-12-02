import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useCan } from '../../core/auth/AuthContext';
import { fr } from '../../i18n/fr';
import { Availability } from './Availability';
import { BookingForm } from './BookingForm';
import { Manage } from './Manage';
import { MyBookings } from './MyBookings';
import s from './rooms.module.css';

/** Page du module « Réservation de salles », chargée à la demande. Réservée aux agents connectés. */
export default function RoomsPage() {
  const canBook = useCan('rooms.book');
  const canManage = useCan('rooms.manage');
  const n = fr.rooms.nav;
  return (
    <>
      <nav className={s.subnav} aria-label={n.label}>
        <NavLink to="/salles" end>
          {n.availability}
        </NavLink>
        {canBook && <NavLink to="/salles/reserver">{n.book}</NavLink>}
        {canBook && <NavLink to="/salles/mes-reservations">{n.mine}</NavLink>}
        {canManage && <NavLink to="/salles/gestion">{n.manage}</NavLink>}
      </nav>
      <Routes>
        <Route index element={<Availability />} />
        <Route
          path="reserver"
          element={canBook ? <BookingForm /> : <Navigate to="/salles" replace />}
        />
        <Route
          path="modifier/:id"
          element={canBook ? <BookingForm /> : <Navigate to="/salles" replace />}
        />
        <Route
          path="mes-reservations"
          element={canBook ? <MyBookings /> : <Navigate to="/salles" replace />}
        />
        <Route
          path="gestion"
          element={canManage ? <Manage /> : <Navigate to="/salles" replace />}
        />
        <Route path="*" element={<Navigate to="/salles" replace />} />
      </Routes>
    </>
  );
}
