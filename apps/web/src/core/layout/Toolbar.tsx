import { Link, useLocation } from 'react-router-dom';
import { fr } from '../../i18n/fr';
import { useOptionalProfile } from '../auth/AuthContext';
import { LOGIN_PATH } from '../auth/RequireAuth';
import { NotificationBell } from '../notifications/NotificationBell';
import { UserMenu } from './UserMenu';
import s from './Toolbar.module.css';

/**
 * Barre blanche : recherche globale, cloche de notifications, profil.
 * La recherche (EF-04) arrive en phase 5.
 */
export function Toolbar() {
  const profile = useOptionalProfile();
  const location = useLocation();
  return (
    <div className={s.toolbar}>
      <form className={s.search} role="search" onSubmit={(e) => e.preventDefault()}>
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="6" />
          <path d="M20 20l-4-4" />
        </svg>
        <input
          type="search"
          aria-label="Recherche"
          placeholder="Rechercher un document, un outil, une actualité…"
        />
      </form>
      {profile ? (
        <>
          <NotificationBell />
          <UserMenu />
        </>
      ) : (
        // Lecture libre (AD-11) : la connexion sert à agir et à lire ce qui est réservé.
        <Link className={s.signIn} to={LOGIN_PATH} state={{ from: location.pathname }}>
          {fr.login.signIn}
        </Link>
      )}
    </div>
  );
}
