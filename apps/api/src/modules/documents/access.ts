/**
 * Règles d'accès du Partage de données (section 2, EF-33, ES-03), en un seul endroit. Le service les applique à
 * chaque liste, lecture et téléchargement ; `visibleWhere` en est la traduction en requête, et les tests vérifient
 * que les deux disent la même chose.
 */

export type AccessLevel = 'ministry' | 'department' | 'restricted';

export interface Viewer {
  id: string;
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

export const isManager = (v: Viewer) => v.permissions.includes('documents.manage');

/** Lire un fichier (le voir dans une liste, l'ouvrir, le télécharger). */
export function canRead(v: Viewer, space: Pick<SpaceRef, 'departmentId'>, f: FileRef): boolean {
  if (isManager(v) || f.ownerId === v.id) return true;
  if (!f.available) return false; // en attente, en quarantaine : le déposant et l'administrateur seulement
  switch (f.accessLevel) {
    case 'ministry':
      return true;
    case 'department':
      return space.departmentId !== null && space.departmentId === v.departmentId;
    case 'restricted':
      return (
        f.grantUserIds.includes(v.id) ||
        (v.departmentId !== null && f.grantDepartmentIds.includes(v.departmentId))
      );
  }
}

/**
 * Déposer et organiser (dossiers, renommage, déplacement, corbeille) dans un espace : le contributeur de la
 * direction propriétaire, un contributeur désigné pour un espace commun, l'administrateur.
 */
export function canContribute(v: Viewer, space: SpaceRef): boolean {
  if (isManager(v)) return true;
  if (!v.permissions.includes('documents.upload')) return false;
  return space.departmentId === null
    ? space.contributorIds.includes(v.id)
    : space.departmentId === v.departmentId;
}

/** Changer le niveau d'accès : le déposant et l'administrateur (section 2). */
export const canChangeAccess = (v: Viewer, f: Pick<FileRef, 'ownerId'>) =>
  isManager(v) || f.ownerId === v.id;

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
  if (isManager(v)) return {};
  const readable: object[] = [{ accessLevel: 'ministry' as const }];
  if (space.departmentId !== null && space.departmentId === v.departmentId) {
    readable.push({ accessLevel: 'department' as const });
  }
  readable.push({
    accessLevel: 'restricted' as const,
    grants: {
      some: {
        OR: [{ userId: v.id }, ...(v.departmentId ? [{ departmentId: v.departmentId }] : [])],
      },
    },
  });
  return { OR: [{ ownerId: v.id }, { currentVersionId: { not: null }, OR: readable }] };
}

/**
 * Même filtre, tous espaces confondus (« Documents récents », recherche) : le niveau « Direction » vaut pour les
 * espaces de la direction de `v`.
 */
export function visibleAnywhereWhere(v: Viewer, ownSpaceIds: string[]) {
  if (isManager(v)) return {};
  const readable: object[] = [
    { accessLevel: 'ministry' as const },
    {
      accessLevel: 'restricted' as const,
      grants: {
        some: {
          OR: [{ userId: v.id }, ...(v.departmentId ? [{ departmentId: v.departmentId }] : [])],
        },
      },
    },
  ];
  if (ownSpaceIds.length) {
    readable.push({ accessLevel: 'department' as const, spaceId: { in: ownSpaceIds } });
  }
  return { OR: [{ ownerId: v.id }, { currentVersionId: { not: null }, OR: readable }] };
}
