/** Formes des réponses de l'API du module Documentation (`/api/documentation`). */
export type Kind = 'law' | 'decree' | 'order' | 'circular' | 'procedure' | 'guide' | 'other';
export type Status = 'draft' | 'in_force' | 'repealed';
export type ScanStatus = 'pending' | 'clean' | 'infected' | 'error';

export interface FileInfo {
  name: string;
  extension: string;
  size: number;
  /** Seulement pour les responsables. */
  scanStatus?: ScanStatus;
}

export interface TextSummary {
  id: string;
  title: string;
  kind: Kind;
  reference: string | null;
  summary: string;
  signedOn: string | null;
  effectiveOn: string | null;
  status: Status;
  publishedAt: string | null;
  updatedAt: string;
  file: FileInfo | null;
}

export interface TextBrief {
  id: string;
  title: string;
  reference: string | null;
  status: Status;
}

export interface TextDetail extends TextSummary {
  downloads?: number;
  replaces: TextBrief | null;
  replacedBy: TextBrief | null;
  abilities: { manage: boolean };
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
