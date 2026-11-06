import type { ReactNode } from 'react';
import { fr } from '../../i18n/fr';
import ui from '../../core/ui/ui.module.css';

type State<T> =
  { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string };

/** Affiche le chargement, l'erreur (avec « Réessayer ») ou le contenu d'une ressource. */
export function Loadable<T>({
  state,
  reload,
  children,
}: {
  state: State<T>;
  reload(): void;
  children(data: T): ReactNode;
}) {
  if (state.status === 'loading') return <p role="status">{fr.admin.common.loading}</p>;
  if (state.status === 'error') {
    return (
      <div role="alert" className={ui.stack}>
        <p className={ui.alert}>{fr.admin.common.loadError}</p>
        <div>
          <button type="button" className={ui.btnSecondary} onClick={reload}>
            {fr.admin.common.retry}
          </button>
        </div>
      </div>
    );
  }
  return <>{children(state.data)}</>;
}
