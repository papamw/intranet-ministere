import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useCan } from '../../core/auth/AuthContext';
import { fr } from '../../i18n/fr';
import { Catalog } from './Catalog';
import { CourseDetailPage } from './CourseDetailPage';
import { CourseForm } from './CourseForm';
import { EnrolleesPage } from './EnrolleesPage';
import s from './training.module.css';

/** Page du module « Formations », chargée à la demande. Réservée aux agents connectés. */
export default function TrainingPage() {
  const canManage = useCan('training.manage');
  const n = fr.training.nav;
  return (
    <>
      <nav className={s.subnav} aria-label={n.label}>
        <NavLink to="/formations" end>
          {n.catalog}
        </NavLink>
        {canManage && <NavLink to="/formations/nouvelle">{n.create}</NavLink>}
      </nav>
      <Routes>
        <Route index element={<Catalog />} />
        <Route
          path="nouvelle"
          element={canManage ? <CourseForm /> : <Navigate to="/formations" replace />}
        />
        <Route
          path="sessions/:id/inscrits"
          element={canManage ? <EnrolleesPage /> : <Navigate to="/formations" replace />}
        />
        <Route
          path=":id/modifier"
          element={canManage ? <CourseForm /> : <Navigate to="/formations" replace />}
        />
        <Route path=":id" element={<CourseDetailPage />} />
        <Route path="*" element={<Navigate to="/formations" replace />} />
      </Routes>
    </>
  );
}
