import { Route, Routes } from 'react-router-dom';
import { ChangePasswordPage } from './core/auth/ChangePasswordPage';
import { LoginPage } from './core/auth/LoginPage';
import {
  AllowVisitors,
  CHANGE_PASSWORD_PATH,
  LOGIN_PATH,
  RequireAuth,
} from './core/auth/RequireAuth';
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
      {/* Lecture libre (AD-11) : l'intranet se consulte sans connexion ; le serveur décide de ce qui est ouvert. */}
      <Route
        path="/*"
        element={
          <AllowVisitors>
            <Layout />
          </AllowVisitors>
        }
      />
    </Routes>
  );
}
