import { fr } from '../../i18n/fr';

export interface FieldError {
  field: string;
  message: string;
}

/** Erreur renvoyée par l'API (ou réseau, statut 0). Le message est destiné à l'utilisateur. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly fieldErrors: FieldError[] = [],
    /** Corps complet de la réponse d'erreur (par exemple `existingId` d'un conflit de nom). */
    readonly body: unknown = null,
  ) {
    super(message);
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD']);
let csrfToken: string | undefined;
let onUnauthorized: (() => void) | undefined;

/** Jeton CSRF de la session courante, joint à toute requête qui modifie des données (ES-02). */
export const setCsrfToken = (token: string | undefined) => {
  csrfToken = token;
};
/** Appelé quand une requête authentifiée reçoit 401 (session expirée ou fermée). */
export const setUnauthorizedHandler = (handler: (() => void) | undefined) => {
  onUnauthorized = handler;
};

export interface RequestOptions {
  /** Faux pour les routes où un 401 est une réponse normale (connexion, lecture du profil). */
  handleUnauthorized?: boolean;
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (!SAFE_METHODS.has(method) && csrfToken) headers['X-CSRF-Token'] = csrfToken;

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, fr.errors.network);
  }

  if (res.status === 204) return undefined as T;
  let data: { message?: unknown; code?: string; errors?: FieldError[] } | null = null;
  try {
    data = await res.json();
  } catch {
    /* corps vide ou non JSON */
  }
  if (!res.ok) {
    if (res.status === 401 && options.handleUnauthorized !== false) onUnauthorized?.();
    const message = typeof data?.message === 'string' ? data.message : fr.errors.generic;
    throw new ApiError(res.status, message, data?.code, data?.errors ?? [], data);
  }
  return data as T;
}

/**
 * Envoi d'un fichier (`multipart/form-data`) avec suivi de la progression : `fetch` ne la donne pas, d'où
 * XMLHttpRequest. Même jeton CSRF et mêmes erreurs que les autres requêtes.
 */
function upload<T>(
  path: string,
  form: FormData,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api${path}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Accept', 'application/json');
    if (csrfToken) xhr.setRequestHeader('X-CSRF-Token', csrfToken);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total);
    };
    xhr.onerror = () => reject(new ApiError(0, fr.errors.network));
    xhr.onabort = () => reject(new ApiError(0, fr.errors.aborted));
    xhr.onload = () => {
      let data: { message?: unknown; code?: string; errors?: FieldError[] } | null = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        /* corps non JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(data as T);
      if (xhr.status === 401) onUnauthorized?.();
      const message = typeof data?.message === 'string' ? data.message : fr.errors.generic;
      reject(new ApiError(xhr.status, message, data?.code, data?.errors ?? [], data));
    };
    signal?.addEventListener('abort', () => xhr.abort());
    xhr.send(form);
  });
}

export const api = {
  upload,
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, options),
  post: <T = void>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('POST', path, body ?? {}, options),
  patch: <T>(path: string, body: unknown, options?: RequestOptions) =>
    request<T>('PATCH', path, body, options),
  put: <T>(path: string, body: unknown, options?: RequestOptions) =>
    request<T>('PUT', path, body, options),
  delete: (path: string, options?: RequestOptions) =>
    request<void>('DELETE', path, undefined, options),
};
