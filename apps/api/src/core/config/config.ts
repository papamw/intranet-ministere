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
  /** Racine du stockage des fichiers déposés (AD-08) : un volume Docker en production. */
  filesDir: string;
  /** Démon ClamAV (EF-34), sur le réseau interne de Docker seulement (ES-12). */
  clamdHost: string;
  clamdPort: number;
  /** Délai maximal d'une analyse ; au-delà, nouvelle tentative plus tard. */
  clamdTimeoutMs: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const production = env.NODE_ENV === 'production';
  const sessionSecret =
    env.SESSION_SECRET ?? (production ? '' : 'dev-only-secret-never-use-in-production-0123');
  if (sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET est requis (32 caractères minimum).');
  }
  // La valeur d'exemple de `.env.example` ne doit jamais signer de vraies sessions (ES-10).
  if (production && /change-me|dev-only|example/i.test(sessionSecret)) {
    throw new Error(
      'SESSION_SECRET est une valeur d’exemple : générez-en une (openssl rand -base64 48).',
    );
  }
  return {
    sessionSecret,
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : production,
    sessionMaxHours: Number(env.SESSION_MAX_HOURS ?? 12),
    jobsEnabled: env.JOBS_ENABLED ? env.JOBS_ENABLED === 'true' : env.NODE_ENV !== 'test',
    jobsPollMs: Number(env.JOBS_POLL_MS ?? 2000),
    filesDir: env.FILES_DIR ?? (production ? '/var/lib/intranet/files' : 'var/files'),
    clamdHost: env.CLAMD_HOST ?? 'clamd',
    clamdPort: Number(env.CLAMD_PORT ?? 3310),
    clamdTimeoutMs: Number(env.CLAMD_TIMEOUT_MS ?? 120_000),
    allowedOrigins: (env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  };
}
