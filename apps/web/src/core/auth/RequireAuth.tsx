import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { fr } from '../../i18n/fr';
import { useAuth } from './AuthContext';

export const LOGIN_PATH = '/connexion';
export const CHANGE_PASSWORD_PATH = '/mot-de-passe';

/**
 * Lecture libre (AD-11) : laisse passer les visiteurs non connectés ; un agent au mot de passe provisoire est
 * toujours renvoyé vers le changement de mot de passe (EF-02).
 */
export function AllowVisitors({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const location = useLocation();
  if (state.status === 'loading') return <p role="status">{fr.loading}</p>;
  // Session expirée pendant le travail : on le dit à la connexion, d'où l'on peut aussi continuer en visiteur.
  if (state.status === 'anonymous' && state.expired) {
    return <Navigate to={LOGIN_PATH} replace state={{ from: location.pathname, expired: true }} />;
  }
  if (state.status === 'authenticated' && state.profile.mustChangePassword) {
    return <Navigate to={CHANGE_PASSWORD_PATH} replace />;
  }
  return <>{children}</>;
}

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
