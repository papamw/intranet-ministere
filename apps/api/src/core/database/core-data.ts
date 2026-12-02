/** Données de référence du noyau, communes au seed et aux tests. */

export const ROLES = [
  {
    code: 'visitor',
    name: 'Visiteur (non connecté)',
    description:
      'Droits de lecture de quiconque n’est pas connecté (AD-11). Aucun compte ne porte ce rôle.',
  },
  { code: 'agent', name: 'Agent', description: 'Consulte et télécharge selon son niveau d’accès.' },
  {
    code: 'contributor',
    name: 'Contributeur de direction',
    description: 'Dépose des documents dans l’espace de sa direction.',
  },
  { code: 'editor', name: 'Éditeur', description: 'Publie et valide les actualités du ministère.' },
  {
    code: 'admin',
    name: 'Administrateur',
    description: 'Gère les modules, les rôles et les paramètres du noyau.',
  },
] as const;

/** Permissions du noyau (`core.<action>`). Celles des modules viennent de leur manifeste. */
export const CORE_PERMISSIONS: Record<(typeof ROLES)[number]['code'], string[]> = {
  visitor: [],
  agent: [],
  contributor: [],
  editor: [],
  admin: [
    'core.users.manage',
    'core.roles.manage',
    'core.modules.manage',
    'core.settings.manage',
    'core.audit.read',
    'core.files.manage',
  ],
};

/** Liste de départ (EF-30), modifiable par l'administrateur ; à confirmer par la DSSI. */
export const DEPARTMENTS = [
  { code: 'CAB-SG', name: 'Cabinet et Secrétariat général' },
  { code: 'DR', name: 'Direction des routes' },
  { code: 'DT', name: 'Direction des transports' },
  { code: 'DAC', name: 'Direction de l’aviation civile' },
  { code: 'DSSI', name: 'Direction des systèmes et services d’information' },
] as const;

/** Paramètres par défaut (EF-65). Les valeurs sont celles du cahier des charges. */
export const DEFAULT_SETTINGS: Record<string, unknown> = {
  'ministry.name': 'Ministère des Infrastructures, des Transports Terrestres et Aériens',
  'session.idle_minutes': 30,
  'files.max_size_mb': 100,
  // Conservation de la quarantaine avant suppression définitive, à confirmer par la DSSI.
  'files.quarantine_days': 30,
  // Liste blanche de départ (EF-32), à confirmer par la DSSI.
  'files.allowed_extensions': [
    'pdf',
    'docx',
    'xlsx',
    'pptx',
    'odt',
    'ods',
    'odp',
    'txt',
    'csv',
    'zip',
    'png',
    'jpg',
  ],
};

/** Rôle des visiteurs non connectés (AD-11) : jamais attribué à un compte. */
export const VISITOR_ROLE = 'visitor';
/** Le visiteur ne reçoit que des permissions de lecture. */
export const isReadPermission = (permission: string) => permission.endsWith('.read');

/** Toutes les permissions du noyau, sans doublon. */
export const CORE_PERMISSION_NAMES = [...new Set(Object.values(CORE_PERMISSIONS).flat())].sort();
