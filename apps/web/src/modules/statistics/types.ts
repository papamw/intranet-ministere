/** Formes des réponses de l'API du module Statistiques (`/api/statistics`). */
export type Kind = 'report' | 'yearbook' | 'bulletin' | 'table' | 'note' | 'other';
export type Status = 'draft' | 'published';
export type ScanStatus = 'pending' | 'clean' | 'infected' | 'error';

export interface FileInfo {
  name: string;
  extension: string;
  size: number;
  /** Seulement pour les responsables. */
  scanStatus?: ScanStatus;
}

export interface Publication {
  id: string;
  title: string;
  kind: Kind;
  summary: string;
  year: number | null;
  status: Status;
  publishedAt: string | null;
  updatedAt: string;
  file: FileInfo | null;
}

export interface PublicationDetail extends Publication {
  downloads?: number;
  abilities: { manage: boolean };
}

export interface Abilities {
  manage: boolean;
  /** Désigner les responsables. */
  administer: boolean;
}

export interface Person {
  id: string;
  firstName: string;
  lastName: string;
  employeeNumber: string;
  department: string | null;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
