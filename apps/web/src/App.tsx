import { Route, Routes } from 'react-router-dom';
import { Layout } from './core/layout/Layout';
import { NAV_ITEMS } from './core/nav/navItems';
import { EmptyPage } from './pages/EmptyPage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {NAV_ITEMS.filter((i) => i.enabled).map((i) => (
          <Route
            key={i.id}
            index={i.route === '/'}
            path={i.route === '/' ? undefined : i.route}
            element={<EmptyPage title={i.name} phase={i.phase} />}
          />
        ))}
        <Route path="*" element={<EmptyPage title="Page introuvable" />} />
      </Route>
    </Routes>
  );
}
