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

/** Visiteur non connecté sur une route en lecture libre (AD-11) : les permissions du rôle visiteur. */
export interface VisitorContext {
  permissions: string[];
}

export type AuthedRequest = Request & { auth?: AuthContext; visitor?: VisitorContext };

/** Permissions de la requête : celles de l'agent connecté, sinon celles du visiteur. */
export const permissionsOf = (req: AuthedRequest): string[] =>
  req.auth?.permissions ?? req.visitor?.permissions ?? [];
