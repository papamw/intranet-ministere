import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import { fr } from '../../i18n/fr';
import { Loadable } from './Loadable';
import { Managers } from './Managers';
import { PublicationDetailPage } from './PublicationDetailPage';
import { PublicationForm } from './PublicationForm';
import { PublicationList } from './PublicationList';
import s from './statistics.module.css';
import type { Abilities } from './types';

/** Page du module « Statistiques », chargée à la demande. Lecture libre ; la gestion dépend de la liste des responsables. */
export default function StatisticsPage() {
  const me = useApi<Abilities>('/statistics/me');
  return (
    <Loadable state={me.state} reload={me.reload}>
      {(abilities) => <Section abilities={abilities} />}
    </Loadable>
  );
}

function Section({ abilities }: { abilities: Abilities }) {
  const { manage, administer } = abilities;
  const n = fr.statistics.nav;
  const guard = (allowed: boolean, el: JSX.Element) =>
    allowed ? el : <Navigate to="/statistiques" replace />;

  return (
    <>
      {(manage || administer) && (
        <nav className={s.subnav} aria-label={n.label}>
          <NavLink to="/statistiques" end>
            {n.all}
          </NavLink>
          {manage && <NavLink to="/statistiques/brouillons">{n.drafts}</NavLink>}
          {manage && <NavLink to="/statistiques/nouvelle">{n.create}</NavLink>}
          {administer && <NavLink to="/statistiques/responsables">{n.managers}</NavLink>}
        </nav>
      )}
      <Routes>
        <Route index element={<PublicationList />} />
        <Route path="brouillons" element={guard(manage, <PublicationList drafts />)} />
        <Route path="nouvelle" element={guard(manage, <PublicationForm />)} />
        <Route path="responsables" element={guard(administer, <Managers />)} />
        <Route path=":id" element={<PublicationDetailPage />} />
        <Route path=":id/modifier" element={guard(manage, <PublicationForm />)} />
        <Route path="*" element={<Navigate to="/statistiques" replace />} />
      </Routes>
    </>
  );
}
