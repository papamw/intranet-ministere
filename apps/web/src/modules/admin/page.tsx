import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { fr } from '../../i18n/fr';
import s from './admin.module.css';
import { AuditSection } from './AuditSection';
import { FilesSection } from './FilesSection';
import { ImportSection } from './ImportSection';
import { ModulesSection } from './ModulesSection';
import { RolesSection } from './RolesSection';
import { UsersSection } from './UsersSection';

/** Page du module « Administration » : modules, utilisateurs, rôles, journal. Chargée à la demande. */
export default function AdminPage() {
  return (
    <>
      <nav className={s.subnav} aria-label={fr.admin.nav.label}>
        <NavLink to="/admin" end>
          {fr.admin.nav.modules}
        </NavLink>
        <NavLink to="/admin/utilisateurs">{fr.admin.nav.users}</NavLink>
        <NavLink to="/admin/roles">{fr.admin.nav.roles}</NavLink>
        <NavLink to="/admin/journal">{fr.admin.nav.audit}</NavLink>
        <NavLink to="/admin/fichiers">{fr.admin.nav.files}</NavLink>
      </nav>
      <Routes>
        <Route index element={<ModulesSection />} />
        <Route path="utilisateurs" element={<UsersSection />} />
        <Route path="utilisateurs/import" element={<ImportSection />} />
        <Route path="roles" element={<RolesSection />} />
        <Route path="journal" element={<AuditSection />} />
        <Route path="fichiers" element={<FilesSection />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </>
  );
}
