import { useEffect, type ReactNode } from 'react';
import { fr } from '../../i18n/fr';
import s from './admin.module.css';

/** En-tête de section : un seul h1 par page (EA-03), titre du document mis à jour. */
export function SectionHead({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children?: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} — ${fr.appName}`;
  }, [title]);
  return (
    <div className={s.head}>
      <div className={s.titles}>
        <h1 className={s.title}>{title}</h1>
        <p className={s.subtitle}>{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
