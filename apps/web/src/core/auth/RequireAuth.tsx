import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { fr } from '../../i18n/fr';
import { useAuth } from './AuthContext';

export const LOGIN_PATH = '/connexion';
export const CHANGE_PASSWORD_PATH = '/mot-de-passe';

/**
 * Protège les pages : sans session, retour à la connexion ; avec un mot de passe provisoire (EF-02),
 * seule la page de changement de mot de passe est accessible. Le serveur applique les mêmes règles (ES-03).
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const location = useLocation();

  if (state.status === 'loading') return <p role="status">{fr.loading}</p>;
  if (state.status === 'anonymous') {
    return (
      <Navigate
        to={LOGIN_PATH}
        replace
        state={{ from: location.pathname, expired: state.expired }}
      />
    );
  }
  if (state.profile.mustChangePassword && location.pathname !== CHANGE_PASSWORD_PATH) {
    return <Navigate to={CHANGE_PASSWORD_PATH} replace />;
  }
  return <>{children}</>;
}
