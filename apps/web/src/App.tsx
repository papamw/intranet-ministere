import { Route, Routes } from 'react-router-dom';
import { ChangePasswordPage } from './core/auth/ChangePasswordPage';
import { LoginPage } from './core/auth/LoginPage';
import { CHANGE_PASSWORD_PATH, LOGIN_PATH, RequireAuth } from './core/auth/RequireAuth';
import { Layout } from './core/layout/Layout';

export function App() {
  return (
    <Routes>
      <Route path={LOGIN_PATH} element={<LoginPage />} />
      <Route
        path={CHANGE_PASSWORD_PATH}
        element={
          <RequireAuth>
            <ChangePasswordPage />
          </RequireAuth>
        }
      />
      <Route
        path="/*"
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      />
    </Routes>
  );
}
