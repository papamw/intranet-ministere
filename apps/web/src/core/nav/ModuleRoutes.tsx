import { Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { fr } from '../../i18n/fr';
import { EmptyPage } from '../../pages/EmptyPage';
import { SearchPage } from '../search/SearchPage';
import { pageForModule } from './modulePages';
import type { NavItem } from './navItems';

function ModulePage({ item }: { item: NavItem }) {
  const Page = pageForModule(item.id);
  return Page ? <Page /> : <EmptyPage title={item.name} text={fr.pages.emptyModule} />;
}

/** Une route par module activé du menu ; tout le reste est « page introuvable ». */
export function ModuleRoutes({ items }: { items: NavItem[] }) {
  return (
    <Suspense fallback={<p role="status">{fr.loading}</p>}>
      <Routes>
        {items
          .filter((i) => i.enabled)
          .map((i) => (
            // Une page de module peut avoir ses propres sous-routes (`/admin/utilisateurs`).
            <Route
              key={i.id}
              path={i.route === '/' ? '/' : `${i.route}/*`}
              element={<ModulePage item={i} />}
            />
          ))}
        <Route path="/recherche" element={<SearchPage />} />
        <Route
          path="*"
          element={<EmptyPage title={fr.pages.notFound} text={fr.pages.notFoundText} />}
        />
      </Routes>
    </Suspense>
  );
}
