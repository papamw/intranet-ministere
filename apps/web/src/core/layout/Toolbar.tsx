import s from './Toolbar.module.css';

/**
 * Barre blanche : recherche globale, cloche de notifications, profil.
 * Gabarit vide de la phase 0 : la recherche (EF-04), les notifications (EF-05)
 * et le profil réel (EF-07) arrivent avec le noyau.
 */
export function Toolbar() {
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
      <button type="button" className={s.bell} aria-label="Notifications">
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
          <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" />
        </svg>
      </button>
      <div className={s.user}>
        <div className={s.avatar} aria-hidden="true">
          PN
        </div>
        <div className={s.userText}>
          <span className={s.userName}>Prénom NOM</span>
          <span className={s.userRole}>Agent · [Direction]</span>
        </div>
      </div>
    </div>
  );
}
