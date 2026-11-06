export const CONFIG = Symbol('CONFIG');

export interface AppConfig {
  /** Clé de signature des jetons CSRF (ES-10 : fournie par l'environnement, jamais dans le dépôt). */
  sessionSecret: string;
  /** Cookie `Secure` (ES-02). Vrai par défaut en production ; à n'abaisser que pour un essai sans TLS. */
  cookieSecure: boolean;
  /** Durée absolue maximale d'une session, quelle que soit l'activité. */
  sessionMaxHours: number;
  /** Origines supplémentaires autorisées pour les requêtes qui modifient des données. */
  allowedOrigins: string[];
  /** Exécuteur de tâches de fond (AD-05) : actif par défaut, sauf en test où les tests le pilotent à la main. */
  jobsEnabled: boolean;
  /** Délai entre deux relevés de la file, en millisecondes. */
  jobsPollMs: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const production = env.NODE_ENV === 'production';
  const sessionSecret =
    env.SESSION_SECRET ?? (production ? '' : 'dev-only-secret-never-use-in-production-0123');
  if (sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET est requis (32 caractères minimum).');
  }
  return {
    sessionSecret,
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : production,
    sessionMaxHours: Number(env.SESSION_MAX_HOURS ?? 12),
    jobsEnabled: env.JOBS_ENABLED ? env.JOBS_ENABLED === 'true' : env.NODE_ENV !== 'test',
    jobsPollMs: Number(env.JOBS_POLL_MS ?? 2000),
    allowedOrigins: (env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  };
}
