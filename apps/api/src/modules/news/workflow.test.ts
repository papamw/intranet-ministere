import { describe, expect, it } from 'vitest';
import { abilities, check, type Action, type NewsStatus, type RuleContext } from './workflow.js';

const ctx = (
  status: NewsStatus,
  who: 'author' | 'editor' | 'agent' | 'manager',
  extra: {
    numbered?: boolean;
    number?: number | null;
    superseded?: boolean;
    authorIsEditor?: boolean;
  } = {},
): RuleContext => ({
  post: {
    status,
    authorId: 'a',
    number: extra.number ?? null,
    supersededById: extra.superseded ? 'x' : null,
  },
  category: { numbered: extra.numbered ?? false },
  actor: {
    id: who === 'author' ? 'a' : 'b',
    permissions: {
      author: extra.authorIsEditor
        ? ['news.read', 'news.submit', 'news.publish']
        : ['news.read', 'news.submit'],
      editor: ['news.read', 'news.submit', 'news.publish'],
      agent: ['news.read'],
      manager: ['news.read', 'news.manage'],
    }[who],
  },
});

describe('circuit de validation (EF-23)', () => {
  it('l’auteur modifie et soumet son brouillon ; personne d’autre ne le soumet', () => {
    expect(check('edit', ctx('draft', 'author'))).toBe('ok');
    expect(check('submit', ctx('draft', 'author'))).toBe('ok');
    expect(check('submit', ctx('draft', 'editor'))).toBe('forbidden');
    expect(check('submit', ctx('draft', 'agent'))).toBe('forbidden');
  });

  it('un agent simple ne peut rien écrire', () => {
    for (const action of [
      'edit',
      'submit',
      'publish',
      'reject',
      'archive',
      'restore',
      'pin',
      'correct',
      'delete',
    ] as Action[]) {
      expect(check(action, ctx('draft', 'agent')), action).toBe('forbidden');
    }
  });

  it('quatre yeux : un éditeur ne publie ni ne refuse sa propre publication', () => {
    const own = ctx('submitted', 'author', { authorIsEditor: true });
    expect(check('publish', own)).toBe('forbidden');
    expect(check('reject', own)).toBe('forbidden');
    expect(check('publish', ctx('submitted', 'editor'))).toBe('ok');
    expect(check('reject', ctx('submitted', 'editor'))).toBe('ok');
  });

  it('on ne publie que ce qui est soumis', () => {
    for (const status of ['draft', 'published', 'rejected', 'archived'] as NewsStatus[]) {
      expect(check('publish', ctx(status, 'editor')), status).toBe('conflict');
      expect(check('reject', ctx(status, 'editor')), status).toBe('conflict');
    }
  });

  it('l’auteur retire sa soumission tant qu’elle n’est pas traitée', () => {
    expect(check('withdraw', ctx('submitted', 'author'))).toBe('ok');
    expect(check('withdraw', ctx('draft', 'author'))).toBe('conflict');
    expect(check('withdraw', ctx('submitted', 'editor'))).toBe('forbidden');
  });

  it('un texte refusé se corrige puis se soumet de nouveau', () => {
    expect(check('edit', ctx('rejected', 'author'))).toBe('ok');
    expect(check('submit', ctx('rejected', 'author'))).toBe('ok');
  });

  it('l’auteur ne modifie plus sa soumission en cours ni sa publication ; un éditeur le peut', () => {
    expect(check('edit', ctx('submitted', 'author'))).toBe('conflict');
    expect(check('edit', ctx('published', 'author'))).toBe('conflict');
    expect(check('edit', ctx('submitted', 'editor'))).toBe('ok');
    expect(check('edit', ctx('published', 'editor'))).toBe('ok');
    expect(check('edit', ctx('archived', 'editor'))).toBe('conflict');
  });

  it('archivage, restauration, épinglage : éditeurs seulement, selon l’état', () => {
    expect(check('archive', ctx('published', 'editor'))).toBe('ok');
    expect(check('archive', ctx('draft', 'editor'))).toBe('conflict');
    expect(check('archive', ctx('published', 'author'))).toBe('forbidden');
    expect(check('restore', ctx('archived', 'editor'))).toBe('ok');
    expect(check('restore', ctx('archived', 'editor', { superseded: true }))).toBe('conflict'); // remplacée par une nouvelle version
    expect(check('pin', ctx('published', 'editor'))).toBe('ok');
    expect(check('pin', ctx('submitted', 'editor'))).toBe('conflict');
  });

  it('suppression : brouillon ou texte refusé, par l’auteur ou par un gestionnaire', () => {
    expect(check('delete', ctx('draft', 'author'))).toBe('ok');
    expect(check('delete', ctx('rejected', 'author'))).toBe('ok');
    expect(check('delete', ctx('draft', 'manager'))).toBe('ok');
    expect(check('delete', ctx('draft', 'editor'))).toBe('forbidden');
    expect(check('delete', ctx('published', 'author'))).toBe('conflict');
    expect(check('delete', ctx('submitted', 'manager'))).toBe('conflict');
  });
});

describe('notes de service (EF-24)', () => {
  const published = (who: 'author' | 'editor', superseded = false) =>
    ctx('published', who, { numbered: true, number: 12, superseded });

  it('une note numérotée publiée n’est plus modifiable, même par un éditeur', () => {
    expect(check('edit', published('editor'))).toBe('conflict');
  });

  it('une note non encore numérotée (brouillon) reste modifiable', () => {
    expect(check('edit', ctx('draft', 'author', { numbered: true, number: null }))).toBe('ok');
  });

  it('le brouillon d’une nouvelle version porte le numéro de la note mais reste modifiable, jusqu’à sa publication', () => {
    expect(check('edit', ctx('draft', 'editor', { numbered: true, number: 12 }))).toBe('ok');
    expect(check('edit', ctx('submitted', 'editor', { numbered: true, number: 12 }))).toBe('ok');
    expect(check('edit', ctx('archived', 'editor', { numbered: true, number: 12 }))).toBe(
      'conflict',
    );
  });

  it('une correction se fait par une nouvelle version, sur la dernière version seulement', () => {
    expect(check('correct', published('editor'))).toBe('ok');
    expect(check('correct', published('editor', true))).toBe('conflict');
    expect(check('correct', published('author'))).toBe('forbidden');
  });
});

describe('capacités proposées à l’interface', () => {
  it('reflètent exactement les règles', () => {
    expect(abilities(ctx('submitted', 'editor'))).toMatchObject({
      publish: true,
      reject: true,
      edit: true,
      submit: false,
      delete: false,
    });
    expect(abilities(ctx('draft', 'author'))).toMatchObject({
      edit: true,
      submit: true,
      delete: true,
      publish: false,
    });
    expect(Object.values(abilities(ctx('published', 'agent'))).every((v) => v === false)).toBe(
      true,
    );
  });
});
