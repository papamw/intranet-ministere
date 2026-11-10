import { useEffect, useId, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import logoUrl from '@intranet/design-tokens/logo.svg';
import { itemsOfRow, type NavItem } from '../nav/navItems';
import { fr } from '../../i18n/fr';
import { topRowOffset } from '../nav/brickOffset';
import s from './TopBar.module.css';

function Tab({ item }: { item: NavItem }) {
  if (!item.enabled) {
    return (
      <span className={s.tab} aria-disabled="true" title={fr.nav.comingSoon}>
        {item.name}
        <span className={s.vh}> ({fr.nav.comingSoon})</span>
      </span>
    );
  }
  return (
    <NavLink to={item.route} end={item.route === '/'} className={s.tab}>
      {item.name}
    </NavLink>
  );
}

function MobileLink({ item }: { item: NavItem }) {
  if (!item.enabled) {
    return (
      <span className={s.mlink} aria-disabled="true">
        {item.name}
        <span className={s.vh}> ({fr.nav.comingSoon})</span>
      </span>
    );
  }
  return (
    <NavLink to={item.route} end={item.route === '/'} className={s.mlink}>
      {item.name}
    </NavLink>
  );
}

export function TopBar({ items, logoSrc }: { items: NavItem[]; logoSrc?: string | null }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const panelId = useId();
  const burgerRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();

  const principales = itemsOfRow(items, 'main');
  const complementaires = itemsOfRow(items, 'complementary');
  const offset = topRowOffset(principales.length, complementaires.length);

  // Le menu se ferme quand on change de page.
  useEffect(() => setMenuOpen(false), [location.pathname]);

  // Échap ferme le menu et rend le focus au bouton.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        burgerRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <header className={s.topbar}>
      <div className={s.brand}>
        <img src={logoSrc ?? logoUrl} alt="" width={44} height={44} />
        <div className={s.brandText}>
          <span className={s.brandTitle}>Intranet</span>
          <span className={s.brandSub}>Infrastructures, Transports Terrestres et Aériens</span>
        </div>
      </div>

      <button
        ref={burgerRef}
        type="button"
        className={s.burger}
        aria-label="Menu"
        aria-expanded={menuOpen}
        aria-controls={panelId}
        onClick={() => setMenuOpen((o) => !o)}
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      {menuOpen && (
        <nav id={panelId} className={s.mpanel} aria-label="Menu principal">
          <ul className={s.mlist}>
            {principales.map((i) => (
              <li key={i.id}>
                <MobileLink item={i} />
              </li>
            ))}
          </ul>
          {complementaires.length > 0 && (
            <>
              <span className={s.mlabel}>MODULES COMPLÉMENTAIRES</span>
              <ul className={s.mlist}>
                {complementaires.map((i) => (
                  <li key={i.id}>
                    <MobileLink item={i} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </nav>
      )}

      <div className={s.tabs} data-testid="tabs">
        <div className={s.bottomRow} data-testid="row-bottom">
          <nav className={s.nav} aria-label="Navigation principale">
            {principales.map((i) => (
              <Tab key={i.id} item={i} />
            ))}
          </nav>
        </div>
        {complementaires.length > 0 && (
          <div
            className={s.topRow}
            data-testid="row-top"
            style={offset ? { transform: `translateX(${offset}px)` } : undefined}
          >
            <nav className={s.nav} aria-label="Modules complémentaires">
              {complementaires.map((i) => (
                <Tab key={i.id} item={i} />
              ))}
            </nav>
          </div>
        )}
      </div>
      <div className={s.spacer} aria-hidden="true" />
    </header>
  );
}
