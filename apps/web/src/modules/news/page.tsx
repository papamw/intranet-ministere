import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useCan } from '../../core/auth/AuthContext';
import { fr } from '../../i18n/fr';
import { AgendaPage } from './AgendaPage';
import { CategoriesPage } from './CategoriesPage';
import { NewsEditor } from './NewsEditor';
import { NewsList } from './NewsList';
import { NewsRead } from './NewsRead';
import s from './news.module.css';
import { StatusList } from './StatusList';

/** Page du module « Actualités et annonces », chargée à la demande. */
export default function NewsPage() {
  const canSubmit = useCan('news.submit');
  const canPublish = useCan('news.publish');
  const canManage = useCan('news.manage');
  const n = fr.news.nav;

  return (
    <>
      {(canSubmit || canPublish || canManage) && (
        <nav className={s.subnav} aria-label={n.label}>
          <NavLink to="/actualites" end>
            {n.list}
          </NavLink>
          {canSubmit && <NavLink to="/actualites/mes-publications">{n.mine}</NavLink>}
          {canPublish && <NavLink to="/actualites/a-valider">{n.moderation}</NavLink>}
          {canPublish && <NavLink to="/actualites/agenda">{n.agenda}</NavLink>}
          {canManage && <NavLink to="/actualites/categories">{n.categories}</NavLink>}
        </nav>
      )}
      <Routes>
        <Route index element={<NewsList />} />
        <Route
          path="nouvelle"
          element={canSubmit ? <NewsEditor /> : <Navigate to="/actualites" replace />}
        />
        <Route
          path="mes-publications"
          element={
            <StatusList
              endpoint="/news/mine"
              title={fr.news.mine.title}
              subtitle={fr.news.mine.subtitle}
              defaultStatus=""
              statuses={['draft', 'submitted', 'rejected', 'published', 'archived']}
              emptyText={fr.news.none}
              basePath="/actualites/mes-publications"
            />
          }
        />
        <Route
          path="a-valider"
          element={
            <StatusList
              endpoint="/news/moderation"
              title={fr.news.moderation.title}
              subtitle={fr.news.moderation.subtitle}
              defaultStatus="submitted"
              statuses={['submitted', 'rejected', 'published', 'archived', 'draft']}
              emptyText={fr.news.moderation.empty}
              basePath="/actualites/a-valider"
            />
          }
        />
        <Route path="agenda" element={<AgendaPage />} />
        <Route path="categories" element={<CategoriesPage />} />
        <Route path=":id" element={<NewsRead />} />
        <Route path=":id/modifier" element={<NewsEditor />} />
        <Route path="*" element={<Navigate to="/actualites" replace />} />
      </Routes>
    </>
  );
}
