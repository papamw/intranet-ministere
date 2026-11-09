/**
 * Règles d'accès du Partage de données (section 2, EF-33, ES-03), en un seul endroit. Le service les applique à
 * chaque liste, lecture et téléchargement ; `visibleWhere` en est la traduction en requête, et les tests vérifient
 * que les deux disent la même chose.
 */

export type AccessLevel = 'ministry' | 'department' | 'restricted';

export interface Viewer {
  /** Vide pour un visiteur non connecté (AD-11). */
  id: string | null;
  departmentId: string | null;
  permissions: string[];
}

export interface SpaceRef {
  departmentId: string | null;
  /** Contributeurs désignés (espace sans direction). */
  contributorIds: string[];
}

export interface FileRef {
  accessLevel: AccessLevel;
  ownerId: string;
  /** Une version a passé l'analyse antivirus (EF-34). */
  available: boolean;
  grantUserIds: string[];
  grantDepartmentIds: string[];
}

export const isManager = (v: Viewer) => v.id !== null && v.permissions.includes('documents.manage');

/** Visiteur non connecté (AD-11) : il ne lit que le niveau « Ministère », et rien d'autre. */
export const isVisitor = (v: Viewer) => v.id === null;

/** Filtre des fichiers lisibles par un visiteur : niveau « Ministère », analysés. */
const visitorWhere: Record<string, unknown> = {
  accessLevel: 'ministry',
  currentVersionId: { not: null },
};

/** Lire un fichier (le voir dans une liste, l'ouvrir, le télécharger). */
export function canRead(v: Viewer, space: Pick<SpaceRef, 'departmentId'>, f: FileRef): boolean {
  if (isVisitor(v)) return f.available && f.accessLevel === 'ministry';
  if (isManager(v) || f.ownerId === v.id) return true;
  if (!f.available) return false; // en attente, en quarantaine : le déposant et l'administrateur seulement
  switch (f.accessLevel) {
    case 'ministry':
      return true;
    case 'department':
      return space.departmentId !== null && space.departmentId === v.departmentId;
    case 'restricted':
      return (
        (v.id !== null && f.grantUserIds.includes(v.id)) ||
        (v.departmentId !== null && f.grantDepartmentIds.includes(v.departmentId))
      );
  }
}

/**
 * Déposer et organiser (dossiers, renommage, déplacement, corbeille) dans un espace : le contributeur de la
 * direction propriétaire, un contributeur désigné pour un espace commun, l'administrateur.
 */
export function canContribute(v: Viewer, space: SpaceRef): boolean {
  if (isVisitor(v)) return false;
  if (isManager(v)) return true;
  if (!v.permissions.includes('documents.upload')) return false;
  return space.departmentId === null
    ? space.contributorIds.includes(v.id!)
    : space.departmentId === v.departmentId;
}

/** Changer le niveau d'accès : le déposant et l'administrateur (section 2). */
export const canChangeAccess = (v: Viewer, f: Pick<FileRef, 'ownerId'>) =>
  !isVisitor(v) && (isManager(v) || f.ownerId === v.id);

/** Niveaux proposés dans un espace : « Direction » n'a pas de sens sans direction propriétaire. */
export const levelsFor = (space: Pick<SpaceRef, 'departmentId'>): AccessLevel[] =>
  space.departmentId === null
    ? ['ministry', 'restricted']
    : ['ministry', 'department', 'restricted'];

/**
 * Filtre Prisma des fichiers visibles par `v` dans un espace donné : même règle que `canRead`, traduite en requête
 * pour que la liste et la pagination ne comptent jamais un fichier interdit.
 */
export function visibleWhere(v: Viewer, space: Pick<SpaceRef, 'departmentId'>) {
  // Jamais de comparaison à un identifiant vide : `userId: null` désignerait les droits accordés à une direction.
  const id = v.id;
  if (id === null) return visitorWhere;
  if (isManager(v)) return {};
  const readable: object[] = [{ accessLevel: 'ministry' as const }];
  if (space.departmentId !== null && space.departmentId === v.departmentId) {
    readable.push({ accessLevel: 'department' as const });
  }
  readable.push({
    accessLevel: 'restricted' as const,
    grants: {
      some: {
        OR: [{ userId: id }, ...(v.departmentId ? [{ departmentId: v.departmentId }] : [])],
      },
    },
  });
  return { OR: [{ ownerId: id }, { currentVersionId: { not: null }, OR: readable }] };
}

/**
 * Même filtre, tous espaces confondus (« Documents récents », recherche) : le niveau « Direction » vaut pour les
 * espaces de la direction de `v`.
 */
export function visibleAnywhereWhere(v: Viewer, ownSpaceIds: string[]) {
  const id = v.id;
  if (id === null) return visitorWhere;
  if (isManager(v)) return {};
  const readable: object[] = [
    { accessLevel: 'ministry' as const },
    {
      accessLevel: 'restricted' as const,
      grants: {
        some: {
          OR: [{ userId: id }, ...(v.departmentId ? [{ departmentId: v.departmentId }] : [])],
        },
      },
    },
  ];
  if (ownSpaceIds.length) {
    readable.push({ accessLevel: 'department' as const, spaceId: { in: ownSpaceIds } });
  }
  return { OR: [{ ownerId: id }, { currentVersionId: { not: null }, OR: readable }] };
}
