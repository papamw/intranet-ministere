import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { fr } from '../../i18n/fr';
import { useOptionalProfile } from '../auth/AuthContext';
import { LOGIN_PATH } from '../auth/RequireAuth';
import { NotificationBell } from '../notifications/NotificationBell';
import { UserMenu } from './UserMenu';
import s from './Toolbar.module.css';

/** Barre blanche : recherche globale (EF-04), cloche de notifications, profil. */
export function Toolbar() {
  const profile = useOptionalProfile();
  const location = useLocation();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  // Sur la page de résultats, le champ reprend la recherche en cours ; ailleurs il se vide.
  useEffect(() => {
    setText(
      location.pathname === '/recherche'
        ? (new URLSearchParams(location.search).get('q') ?? '')
        : '',
    );
  }, [location.pathname, location.search]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    navigate(`/recherche?q=${encodeURIComponent(text.trim())}`);
  };
  return (
    <div className={s.toolbar}>
      <form className={s.search} role="search" onSubmit={submit}>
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
          aria-label={fr.search.label}
          placeholder={fr.search.placeholder}
          value={text}
          maxLength={100}
          onChange={(e) => setText(e.target.value)}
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
