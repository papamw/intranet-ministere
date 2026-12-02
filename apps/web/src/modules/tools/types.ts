/** Réponses de l'API du module Outils (`apps/api/src/modules/tools`). */

export type ScanStatus = 'pending' | 'clean' | 'infected' | 'error';
export type RequestStatus = 'received' | 'studying' | 'accepted' | 'refused';

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  tools: number;
}

export interface ToolVersion {
  id: string;
  version: string;
  name: string;
  size: number;
  sha256: string;
  publishedAt: string;
  /** Visible de l'administrateur seulement. */
  scanStatus?: ScanStatus;
}

export interface Tool {
  id: string;
  name: string;
  abbreviation: string;
  categoryId: string;
  description: string;
  platforms: string[];
  featured: boolean;
  active: boolean;
  latest: ToolVersion | null;
  /** Administrateur seulement. */
  downloads?: number;
}

export interface ToolDetail extends Tool {
  versions: ToolVersion[];
}

export interface ToolRequest {
  id: string;
  title: string;
  justification: string;
  status: RequestStatus;
  response: string | null;
  requester: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RequestPage {
  items: ToolRequest[];
  total: number;
  page: number;
  pageSize: number;
}
