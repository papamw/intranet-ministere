/**
 * Règles du circuit de validation (EF-23, EF-24), séparées de l'accès aux données pour être testées seules.
 * Chaque action a un droit (qui) et un état (quand) : un droit manquant donne 403, un état incompatible 409.
 */
export type NewsStatus = 'draft' | 'submitted' | 'published' | 'rejected' | 'archived';

export interface RuleContext {
  post: {
    status: NewsStatus;
    authorId: string;
    number: number | null;
    supersededById: string | null;
  };
  category: { numbered: boolean };
  actor: { id: string; permissions: string[] };
}

const has = (c: RuleContext, permission: string) => c.actor.permissions.includes(permission);
const isAuthor = (c: RuleContext) => c.post.authorId === c.actor.id;
const isEditor = (c: RuleContext) => has(c, 'news.publish');

/**
 * Une note de service publiée (ou archivée) n'est plus modifiable : toute correction crée une nouvelle version (EF-24).
 * Le brouillon de cette nouvelle version porte déjà le numéro de la note, mais reste modifiable.
 */
export const isLockedNote = (c: Pick<RuleContext, 'post' | 'category'>) =>
  c.category.numbered &&
  c.post.number !== null &&
  (c.post.status === 'published' || c.post.status === 'archived');

interface Rule {
  right: (c: RuleContext) => boolean;
  state: (c: RuleContext) => boolean;
}

export const rules = {
  /** L'auteur modifie son brouillon ou son texte refusé ; un éditeur modifie tout ce qui n'est pas verrouillé. */
  edit: {
    right: (c) => (isAuthor(c) && has(c, 'news.submit')) || isEditor(c),
    state: (c) =>
      !isLockedNote(c) &&
      (c.post.status === 'draft' || c.post.status === 'rejected'
        ? true
        : (c.post.status === 'submitted' || c.post.status === 'published') && isEditor(c)),
  },
  submit: {
    right: (c) => isAuthor(c) && has(c, 'news.submit'),
    state: (c) => c.post.status === 'draft' || c.post.status === 'rejected',
  },
  withdraw: { right: (c) => isAuthor(c), state: (c) => c.post.status === 'submitted' },
  /** Quatre yeux : l'éditeur qui valide n'est jamais l'auteur (EF-23). */
  publish: {
    right: (c) => isEditor(c) && !isAuthor(c),
    state: (c) => c.post.status === 'submitted',
  },
  reject: {
    right: (c) => isEditor(c) && !isAuthor(c),
    state: (c) => c.post.status === 'submitted',
  },
  archive: { right: isEditor, state: (c) => c.post.status === 'published' },
  restore: {
    right: isEditor,
    state: (c) => c.post.status === 'archived' && c.post.supersededById === null,
  },
  pin: { right: isEditor, state: (c) => c.post.status === 'published' },
  correct: {
    right: isEditor,
    state: (c) => c.post.status === 'published' && c.post.supersededById === null,
  },
  delete: {
    right: (c) => (isAuthor(c) && has(c, 'news.submit')) || has(c, 'news.manage'),
    state: (c) => c.post.status === 'draft' || c.post.status === 'rejected',
  },
} satisfies Record<string, Rule>;

export type Action = keyof typeof rules;

export type Verdict = 'ok' | 'forbidden' | 'conflict';

export function check(action: Action, c: RuleContext): Verdict {
  const rule: Rule = rules[action];
  if (!rule.right(c)) return 'forbidden';
  return rule.state(c) ? 'ok' : 'conflict';
}

/** Actions que l'interface peut proposer à cet utilisateur sur cette publication. */
export function abilities(c: RuleContext): Record<Action, boolean> {
  return Object.fromEntries(
    (Object.keys(rules) as Action[]).map((a) => [a, check(a, c) === 'ok']),
  ) as Record<Action, boolean>;
}
