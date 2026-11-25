import type { ReactNode } from 'react';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';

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
