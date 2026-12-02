import { useEffect, type ReactNode } from 'react';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './tools.module.css';

/** En-tête de page : un seul h1 (EA-03) ; le titre du document suit. */
export function Head({ title, subtitle }: { title: string; subtitle?: string }) {
  useEffect(() => {
    document.title = `${title} — ${fr.appName}`;
  }, [title]);
  return (
    <div className={s.head}>
      <h1 className={s.title}>{title}</h1>
      {subtitle && <p className={s.subtitle}>{subtitle}</p>}
    </div>
  );
}

type State<T> =
  { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string };

/** Chargement, erreur avec « Réessayer », ou contenu. */
export function Loadable<T>({
  state,
  reload,
  children,
}: {
  state: State<T>;
  reload(): void;
  children(data: T): ReactNode;
}) {
  if (state.status === 'loading') return <p role="status">{fr.loading}</p>;
  if (state.status === 'error') {
    return (
      <div role="alert" className={ui.stack}>
        <p className={ui.alert}>{state.message}</p>
        <div>
          <button type="button" className={ui.btnSecondary} onClick={reload}>
            {fr.nav.retry}
          </button>
        </div>
      </div>
    );
  }
  return <>{children(state.data)}</>;
}

export const downloadUrl = (toolId: string, versionId?: string) =>
  `/api/tools/${toolId}${versionId ? `/versions/${versionId}` : ''}/download`;

export const DownloadIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" />
  </svg>
);
