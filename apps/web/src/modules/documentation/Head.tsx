import { useEffect, type ReactNode } from 'react';
import { fr } from '../../i18n/fr';
import s from './documentation.module.css';

/** En-tête de page : un seul h1 (EA-03) ; le titre du document suit. */
export function Head({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} — ${fr.appName}`;
  }, [title]);
  return (
    <div className={s.head}>
      <div className={s.titles}>
        <h1 className={s.title}>{title}</h1>
        {subtitle && <p className={s.subtitle}>{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}
