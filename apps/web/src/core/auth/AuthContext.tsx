import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, api, setCsrfToken, setUnauthorizedHandler } from '../api/client';

export interface Profile {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  mustChangePassword: boolean;
  department: { id: string; code: string; name: string } | null;
  roles: string[];
  permissions: string[];
  csrfToken: string;
}

type State =
  | { status: 'loading' }
  | { status: 'anonymous'; expired: boolean }
  | { status: 'authenticated'; profile: Profile };

interface AuthApi {
  state: State;
  login(identifier: string, password: string): Promise<Profile>;
  logout(): Promise<void>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
}

const AuthContext = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' });

  // Le jeton CSRF suit la session courante.
  useEffect(() => {
    setCsrfToken(state.status === 'authenticated' ? state.profile.csrfToken : undefined);
  }, [state]);

  // Session expirée ou fermée côté serveur : retour à la connexion, avec un message.
  useEffect(() => {
    setUnauthorizedHandler(() => setState({ status: 'anonymous', expired: true }));
    return () => setUnauthorizedHandler(undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .get<Profile>('/auth/me', { handleUnauthorized: false })
      .then((profile) => !cancelled && setState({ status: 'authenticated', profile }))
      .catch(() => !cancelled && setState({ status: 'anonymous', expired: false }));
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (identifier: string, password: string) => {
    const profile = await api.post<Profile>(
      '/auth/login',
      { identifier, password },
      { handleUnauthorized: false },
    );
    setCsrfToken(profile.csrfToken);
    setState({ status: 'authenticated', profile });
    return profile;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', undefined, { handleUnauthorized: false });
    } catch (e) {
      // Une session déjà fermée suffit : on repart de l'écran de connexion dans tous les cas.
      if (!(e instanceof ApiError)) throw e;
    }
    setState({ status: 'anonymous', expired: false });
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    await api.post('/auth/change-password', { currentPassword, newPassword });
    const profile = await api.get<Profile>('/auth/me');
    setState({ status: 'authenticated', profile });
  }, []);

  const value = useMemo(
    () => ({ state, login, logout, changePassword }),
    [state, login, logout, changePassword],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé sous <AuthProvider>.');
  return ctx;
}

/** Profil de l'utilisateur connecté ; à n'utiliser que sous `RequireAuth`. */
export function useProfile(): Profile {
  const { state } = useAuth();
  if (state.status !== 'authenticated') throw new Error('useProfile exige une session ouverte.');
  return state.profile;
}

/** Vrai si l'utilisateur détient la permission. Sert à choisir ce qu'on affiche ; le serveur vérifie toujours (ES-03). */
export function useCan(permission: string): boolean {
  const { state } = useAuth();
  return state.status === 'authenticated' && state.profile.permissions.includes(permission);
}
