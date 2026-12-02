import { useEffect, useId, type ReactNode } from 'react';
import logoUrl from '@intranet/design-tokens/logo.png';
import markUrl from '@intranet/design-tokens/logo-mark.png';
import { fr } from '../../i18n/fr';
import s from './AuthShell.module.css';

/** Cadre des pages hors navigation (connexion, changement de mot de passe) : un seul h1, repères header/main. */
export function AuthShell({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} — ${fr.appName}`;
  }, [title]);
  return (
    <div className={s.page}>
      <a className="skip-link" href="#contenu">
        Aller au contenu
      </a>
      <header className={s.bar}>
        <img className={s.logo} src={markUrl} alt="" width={56} height={44} />
        <div className={s.brandText}>
          <span className={s.brandTitle}>{fr.appName}</span>
          <span className={s.brandSub}>{fr.ministry}</span>
        </div>
      </header>
      <main id="contenu" className={s.main} tabIndex={-1}>
        <div className={s.card}>
          <img className={s.fullLogo} src={logoUrl} alt={fr.logoAlt} width={120} height={123} />
          <h1 className={s.title}>{title}</h1>
          {intro && <p className={s.intro}>{intro}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}

/** Champ de formulaire accessible : étiquette visible, aide et erreur reliées au champ (EA-07). */
export function Field(props: {
  label: string;
  type?: string;
  value: string;
  onChange(value: string): void;
  autoComplete?: string;
  hint?: string;
  error?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  const describedBy =
    [props.hint && `${id}-hint`, props.error && `${id}-error`].filter(Boolean).join(' ') ||
    undefined;
  return (
    <div className={s.field}>
      <label className={s.label} htmlFor={id}>
        {props.label}
      </label>
      <input
        id={id}
        className={s.input}
        type={props.type ?? 'text'}
        value={props.value}
        autoComplete={props.autoComplete}
        autoFocus={props.autoFocus}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.hint && (
        <span id={`${id}-hint`} className={s.hint}>
          {props.hint}
        </span>
      )}
      {props.error && (
        <span id={`${id}-error`} className={s.fieldError}>
          {props.error}
        </span>
      )}
    </div>
  );
}

export { s as authStyles };
