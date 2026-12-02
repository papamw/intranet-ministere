import { useEffect, useState } from 'react';
import { api } from '../api/client';

export interface Branding {
  name: string | null;
  /** Adresse du logo personnalisé, prêt (analysé) ; sinon le logo des jetons de design reste affiché. */
  logoUrl: string | null;
}

const DEFAULT: Branding = { name: null, logoUrl: null };

/**
 * Identité publique (EF-65) : nom du ministère et logo choisis par l'administrateur. Route ouverte à tous ; en cas
 * d'échec, l'interface garde ses valeurs par défaut — l'identité ne doit jamais empêcher d'afficher la page.
 */
export function useBranding(): Branding {
  const [branding, setBranding] = useState<Branding>(DEFAULT);
  useEffect(() => {
    let cancelled = false;
    api
      .get<Branding>('/branding')
      .then((b) => !cancelled && setBranding(b))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return branding;
}
