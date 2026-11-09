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
  /** Le message « session expirée » a été montré : l'utilisateur continue en visiteur. */
  acknowledgeExpiry(): void;
}

const AuthContext = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' });

  // Le jeton CSRF suit la session courante.
  useEffect(() => {
    setCsrfToken(state.status === 'authenticated' ? state.profile.csrfToken : undefined);
  }, [state]);

  // Session expirée ou fermée côté serveur : l'agent redevient visiteur, avec un message à la connexion.
  // Un visiteur qui reçoit 401 (page réservée) reste simplement visiteur (AD-11).
  useEffect(() => {
    setUnauthorizedHandler(() =>
      setState((prev) =>
        prev.status === 'authenticated' ? { status: 'anonymous', expired: true } : prev,
      ),
    );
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

  const acknowledgeExpiry = useCallback(
    () =>
      setState((prev) =>
        prev.status === 'anonymous' && prev.expired
          ? { status: 'anonymous', expired: false }
          : prev,
      ),
    [],
  );

  const value = useMemo(
    () => ({ state, login, logout, changePassword, acknowledgeExpiry }),
    [state, login, logout, changePassword, acknowledgeExpiry],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé sous <AuthProvider>.');
  return ctx;
}

/** Profil de l'agent connecté, ou `null` pour un visiteur (lecture libre, AD-11). */
export function useOptionalProfile(): Profile | null {
  const { state } = useAuth();
  return state.status === 'authenticated' ? state.profile : null;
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
