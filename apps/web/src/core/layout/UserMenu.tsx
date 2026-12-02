import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fr } from '../../i18n/fr';
import { useAuth, useProfile } from '../auth/AuthContext';
import { CHANGE_PASSWORD_PATH } from '../auth/RequireAuth';
import { initials, roleLabel } from '../auth/roles';
import s from './UserMenu.module.css';

/** Profil de l'utilisateur et menu de déconnexion (EF-07). */
export function UserMenu() {
  const profile = useProfile();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const fullName = `${profile.firstName} ${profile.lastName}`;
  const detail = [roleLabel(profile.roles), profile.department?.code].filter(Boolean).join(' · ');

  return (
    <div className={s.wrap} ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={s.trigger}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={s.avatar} aria-hidden="true">
          {initials(profile.firstName, profile.lastName)}
        </span>
        <span className={s.text}>
          <span className={s.name}>{fullName}</span>
          <span className={s.role}>{detail}</span>
        </span>
      </button>
      {open && (
        <div id={menuId} className={s.menu}>
          <Link className={s.item} to={CHANGE_PASSWORD_PATH} onClick={() => setOpen(false)}>
            {fr.user.changePassword}
          </Link>
          <button
            type="button"
            className={s.item}
            onClick={() => void logout().then(() => navigate('/'))}
          >
            {fr.user.logout}
          </button>
        </div>
      )}
    </div>
  );
}
