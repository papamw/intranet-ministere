import { useEffect, useState, type ReactNode } from 'react';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './documents.module.css';
import type { AccessLevel, ScanStatus } from './types';

const t = fr.documents;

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

const UNITS = ['o', 'Ko', 'Mo', 'Go'];
/** « 1,2 Mo » */
export function formatSize(bytes: number): string {
  let n = bytes;
  let u = 0;
  while (n >= 1024 && u < UNITS.length - 1) {
    n /= 1024;
    u++;
  }
  const digits = u === 0 || n >= 10 ? 0 : 1;
  return `${n.toLocaleString('fr-FR', { maximumFractionDigits: digits })} ${UNITS[u]}`;
}

export const AccessPill = ({ level }: { level: AccessLevel }) => (
  <span className={ui.pill}>{t.access[level]}</span>
);

/** État de l'analyse, montré au déposant et à l'administrateur tant que le fichier n'est pas disponible. */
export function StatusTag({ status }: { status?: ScanStatus }) {
  if (!status || status === 'clean') return null;
  const bad = status === 'infected' || status === 'error';
  return <span className={`${s.status} ${bad ? s.statusBad : ''}`}>{t.status[status]}</span>;
}

export const ExtBadge = ({ ext }: { ext: string }) => (
  <span className={s.ext} aria-hidden="true">
    {ext}
  </span>
);

export const FolderBadge = () => (
  <span className={`${s.ext} ${s.folderIcon}`} aria-hidden="true">
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  </span>
);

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

export const downloadUrl = (fileId: string, versionId?: string) =>
  `/api/documents/files/${fileId}${versionId ? `/versions/${versionId}` : ''}/download`;

/**
 * Action à confirmer (mise à la corbeille) : le premier clic montre la question et deux boutons, sans fenêtre
 * surgissante ; le focus va sur « Annuler ».
 */
export function ConfirmButton({
  label,
  question,
  onConfirm,
  busy,
}: {
  label: string;
  question: string;
  onConfirm(): void;
  busy?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className={ui.btnSecondary} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <div className={ui.stack} role="group" aria-label={label}>
      <p className={ui.notice}>{question}</p>
      <div className={ui.row}>
        <button type="button" className={ui.btn} disabled={busy} onClick={onConfirm}>
          {label}
        </button>
        <button
          type="button"
          className={ui.btnSecondary}
          autoFocus
          onClick={() => setAsking(false)}
        >
          {fr.documents.detail.cancel}
        </button>
      </div>
    </div>
  );
}
