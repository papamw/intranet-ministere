/** Réponses de l'API du module Applications (`apps/api/src/modules/applications`). */

export type AppStatus = 'production' | 'test' | 'maintenance';
export type IdeaStatus = 'received' | 'studying' | 'accepted' | 'refused';

export interface Domain {
  id: string;
  name: string;
  sortOrder: number;
  applications: number;
}

export interface Application {
  id: string;
  name: string;
  abbreviation: string;
  domainId: string;
  description: string;
  service: string;
  status: AppStatus;
  guideUrl: string | null;
  sortOrder: number;
  visible: boolean;
  /** Administrateur seulement : les agents passent par `/open`, qui compte le clic. */
  url?: string;
  clicks?: number;
}

export interface Idea {
  id: string;
  title: string;
  description: string;
  status: IdeaStatus;
  response: string | null;
  author: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IdeaPage {
  items: Idea[];
  total: number;
  page: number;
  pageSize: number;
}
