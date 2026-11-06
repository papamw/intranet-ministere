import { useCallback, useEffect, useState } from 'react';
import { api } from './client';

type State<T> =
  { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string };

/**
 * Charge une ressource. Les données déjà affichées sont conservées pendant un rechargement (pas de clignotement) ;
 * `path` à `null` suspend le chargement. `setData` permet de mettre à jour localement après une modification.
 */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<State<T>>({ status: 'loading' });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (path === null) return;
    let cancelled = false;
    api
      .get<T>(path)
      .then((data) => !cancelled && setState({ status: 'ready', data }))
      .catch((e: Error) => !cancelled && setState({ status: 'error', message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [path, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  const setData = useCallback((updater: (data: T) => T) => {
    setState((s) => (s.status === 'ready' ? { status: 'ready', data: updater(s.data) } : s));
  }, []);
  return { state, reload, setData };
}
