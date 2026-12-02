/** Formes des réponses de l'API du module Actualités (`docs/news-api.md`). */
export type NewsStatus = 'draft' | 'submitted' | 'published' | 'rejected' | 'archived';

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  numbered: boolean;
  posts?: number;
}

export interface PostSummary {
  id: string;
  title: string;
  excerpt: string;
  category: { id: string; name: string; numbered: boolean } | null;
  author: { id: string; firstName: string; lastName: string } | null;
  status: NewsStatus;
  pinned: boolean;
  publishedAt: string | null;
  scheduled: boolean;
  expiresAt: string | null;
  reference: string | null;
  version: number;
  submittedAt: string | null;
  updatedAt: string;
}

export type Action =
  | 'edit'
  | 'submit'
  | 'withdraw'
  | 'publish'
  | 'reject'
  | 'archive'
  | 'restore'
  | 'pin'
  | 'correct'
  | 'delete';

export interface Attachment {
  id: string;
  role: 'image' | 'attachment';
  name: string;
  extension: string;
  size: number;
  /** Présent seulement pour l'auteur et les éditeurs. */
  scanStatus?: 'pending' | 'clean' | 'infected' | 'error';
}

export interface PostDetail extends PostSummary {
  image: Attachment | null;
  attachments: Attachment[];
  body: string;
  rejectionReason: string | null;
  supersededById: string | null;
  supersedesId: string | null;
  locked: boolean;
  versions: { id: string; version: number; status: NewsStatus }[];
  abilities: Record<Action, boolean>;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AgendaEvent {
  id: string;
  title: string;
  date: string;
  time: string | null;
  location: string | null;
}
