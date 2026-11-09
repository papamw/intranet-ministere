/** Réponses de l'API du Partage de données (`apps/api/src/modules/documents`). */

export type AccessLevel = 'ministry' | 'department' | 'restricted';
export type Family = 'document' | 'spreadsheet' | 'presentation' | 'data' | 'image';
export type ScanStatus = 'pending' | 'clean' | 'infected' | 'error';
export type SortKey = 'name' | 'type' | 'size' | 'owner' | 'updatedAt' | 'access';

export interface Space {
  id: string;
  name: string;
  departmentId: string | null;
  common: boolean;
  active: boolean;
  mine: boolean;
  canContribute: boolean;
  accessLevels: AccessLevel[];
}

export interface FileSummary {
  id: string;
  name: string;
  extension: string;
  family: Family | null;
  size: number;
  owner: { id: string; name: string };
  updatedAt: string;
  accessLevel: AccessLevel;
  available: boolean;
  /** Visible du déposant et de l'administrateur seulement. */
  status?: ScanStatus;
  version: number | null;
  spaceId: string;
  folderId: string | null;
  space?: { id: string; name: string };
}

export interface FolderSummary {
  id: string;
  name: string;
  updatedAt: string;
}

export interface Listing {
  space: {
    id: string;
    name: string;
    common: boolean;
    canContribute: boolean;
    accessLevels: AccessLevel[];
  };
  breadcrumb: { id: string; name: string }[];
  folders: FolderSummary[];
  items: FileSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface FileDetail extends FileSummary {
  space: { id: string; name: string; common: boolean };
  breadcrumb: { id: string; name: string }[];
  versions: {
    id: string;
    version: number;
    size: number;
    uploadedBy: { id: string; name: string };
    createdAt: string;
    status: ScanStatus;
    current: boolean;
  }[];
  restricted?: {
    users: { id: string; name: string }[];
    departments: { id: string; name: string }[];
  };
  accessLevels: AccessLevel[];
  abilities: {
    download: boolean;
    rename: boolean;
    move: boolean;
    delete: boolean;
    replace: boolean;
    changeAccess: boolean;
  };
}

export interface Trash {
  retentionDays: number;
  files: (FileSummary & { deletedAt: string; purgeAt: string })[];
  folders: {
    id: string;
    name: string;
    space: { id: string; name: string };
    deletedAt: string;
    purgeAt: string;
  }[];
}

export interface Recipients {
  users: { id: string; name: string; department: string | null }[];
  departments: { id: string; name: string }[];
}
