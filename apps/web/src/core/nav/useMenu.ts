import { useCallback, useEffect, useState } from 'react';
import type { MenuResponse } from '@intranet/shared';
import { api } from '../api/client';
import type { NavItem } from './navItems';

type MenuState =
  { status: 'loading' } | { status: 'ready'; items: NavItem[] } | { status: 'error' };

/** Menu de l'utilisateur connecté, construit par l'API selon les modules activés et ses droits (EF-03). */
export function useMenu() {
  const [state, setState] = useState<MenuState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .get<MenuResponse>('/menu')
      .then((res) => !cancelled && setState({ status: 'ready', items: res.items }))
      .catch(() => !cancelled && setState((s) => (s.status === 'ready' ? s : { status: 'error' })));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  /** Nouvelle tentative après une erreur : repasse par l'état de chargement. */
  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);
  /** Rechargement discret : le menu affiché reste en place jusqu'à la nouvelle réponse. */
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, retry, reload };
}
