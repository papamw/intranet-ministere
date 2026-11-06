import type { Request } from 'express';

export const SESSION_COOKIE = 'intranet_sid';
export const CSRF_HEADER = 'x-csrf-token';

/** Contexte d'authentification attaché à la requête par `AuthGuard`. */
export interface AuthContext {
  user: {
    id: string;
    employeeNumber: string;
    firstName: string;
    lastName: string;
    email: string;
    mustChangePassword: boolean;
    department: { id: string; code: string; name: string } | null;
  };
  sessionId: string;
  roles: string[];
  permissions: string[];
}

export type AuthedRequest = Request & { auth?: AuthContext };
