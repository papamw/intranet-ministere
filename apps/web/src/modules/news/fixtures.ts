import { ADMIN_PROFILE } from '../../test/fixtures';
import type { Action, PostDetail, PostSummary } from './types';

export const profileWith = (...permissions: string[]) => ({ ...ADMIN_PROFILE, permissions });
export const EDITOR = profileWith('news.read', 'news.submit', 'news.publish');
export const CONTRIBUTOR = profileWith('news.read', 'news.submit');
export const READER = profileWith('news.read');
export const MANAGER = profileWith('news.read', 'news.submit', 'news.publish', 'news.manage');

export const CATEGORIES = {
  items: [
    { id: 'c-1', name: 'Notes de service', sortOrder: 10, numbered: true, posts: 3 },
    { id: 'c-2', name: 'Informatique', sortOrder: 30, numbered: false, posts: 0 },
  ],
};

export const summary = (id: string, extra: Partial<PostSummary> = {}): PostSummary => ({
  id,
  title: `Titre ${id}`,
  excerpt: `Extrait ${id}.`,
  category: { id: 'c-2', name: 'Informatique', numbered: false },
  author: { id: 'u-9', firstName: 'Moussa', lastName: 'Fall' },
  status: 'published',
  pinned: false,
  publishedAt: '2026-11-04T09:00:00.000Z',
  scheduled: false,
  expiresAt: null,
  reference: null,
  version: 1,
  submittedAt: null,
  updatedAt: '2026-11-04T09:00:00.000Z',
  ...extra,
});

const NO: Record<Action, boolean> = {
  edit: false,
  submit: false,
  withdraw: false,
  publish: false,
  reject: false,
  archive: false,
  restore: false,
  pin: false,
  correct: false,
  delete: false,
};

export const detail = (
  id: string,
  extra: Partial<PostDetail> = {},
  can: Partial<Record<Action, boolean>> = {},
): PostDetail => ({
  ...summary(id),
  body: '<h2>Sous-titre</h2><p>Un <strong>texte</strong> important.</p>',
  rejectionReason: null,
  supersededById: null,
  supersedesId: null,
  locked: false,
  versions: [],
  image: null,
  attachments: [],
  abilities: { ...NO, ...can },
  ...extra,
});

export const page = <T>(items: T[], total = items.length, current = 1) => ({
  items,
  total,
  page: current,
  pageSize: 10,
});
