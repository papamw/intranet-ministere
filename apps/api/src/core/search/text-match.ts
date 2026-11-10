import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../database/prisma-client.js';

/** Mots de la recherche : au plus 6, chacun doit se retrouver (dans l'un des champs). */
export const MAX_TERMS = 6;
export const CANDIDATE_CAP = 300;

export const termsOf = (text: string): string[] =>
  text
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, MAX_TERMS);

/** Minuscules et sans accents, pour comparer et situer un extrait. */
export const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const IDENT = /^[a-z_][a-z0-9_]*$/;
const likeEscape = (t: string) => t.replace(/[\\%_]/g, (c) => `\\${c}`);

export interface MatchSource {
  /** Table du module (`news_posts`). Identifiants écrits par le module : validés, jamais issus de la requête. */
  table: string;
  idColumn?: string;
  /** Champs cherchés ; le premier est le titre (une correspondance dedans passe devant). */
  columns: string[];
  /** Colonne de date pour départager (récent d'abord). */
  dateColumn?: string;
  /** Condition SQL additionnelle (ex. `deleted_at IS NULL`), écrite par le module. */
  where?: Prisma.Sql;
}

/**
 * Premier tri : identifiants des lignes dont les champs contiennent tous les mots, sans tenir compte de la casse ni
 * des accents. C'est tout ce que fait cette étape : **les droits d'accès sont appliqués ensuite, par le module**, sur
 * ces identifiants, avec les mêmes règles que ses listes. Le texte saisi est toujours un paramètre, jamais du SQL.
 */
export async function matchIds(
  prisma: PrismaClient,
  source: MatchSource,
  text: string,
): Promise<string[]> {
  const idents = [
    source.table,
    source.idColumn ?? 'id',
    ...source.columns,
    source.dateColumn ?? '',
  ];
  for (const i of idents.filter(Boolean))
    if (!IDENT.test(i)) throw new Error(`Identifiant SQL invalide : ${i}`);
  const terms = termsOf(text);
  if (!terms.length) return [];

  const doc = Prisma.raw(`unaccent(lower(concat_ws(' ', ${source.columns.join(', ')})))`);
  const title = Prisma.raw(`unaccent(lower(${source.columns[0]}))`);
  const conditions = terms.map(
    (t) => Prisma.sql`${doc} LIKE ${`%${likeEscape(fold(t))}%`} ESCAPE '\\'`,
  );
  const first = `%${likeEscape(fold(terms[0]!))}%`;
  const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT ${Prisma.raw(source.idColumn ?? 'id')}::text AS id
    FROM ${Prisma.raw(source.table)}
    WHERE ${Prisma.join(conditions, ' AND ')}
    ${source.where ? Prisma.sql`AND ${source.where}` : Prisma.empty}
    ORDER BY (${title} LIKE ${first} ESCAPE '\\') DESC
    ${source.dateColumn ? Prisma.sql`, ${Prisma.raw(source.dateColumn)} DESC NULLS LAST` : Prisma.empty}
    LIMIT ${CANDIDATE_CAP}`);
  return rows.map((r) => r.id);
}

/** Texte court autour de la première correspondance. */
export function excerptOf(text: string, query: string, radius = 80): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= radius * 2) return clean;
  const folded = fold(clean);
  const term = termsOf(query)
    .map(fold)
    .find((t) => folded.includes(t));
  // Le repli sur le début sert quand le texte change de longueur en perdant ses accents (ligatures).
  const at = term && folded.length === clean.length ? folded.indexOf(term) : 0;
  const start = Math.max(0, at - radius);
  const end = Math.min(clean.length, at + radius);
  return `${start > 0 ? '… ' : ''}${clean.slice(start, end)}${end < clean.length ? ' …' : ''}`;
}

/** Remet les lignes dans l'ordre des identifiants de départ (pertinence), puis découpe la page demandée. */
export function pageInOrder<T extends { id: string }>(
  order: string[],
  rows: T[],
  offset: number,
  limit: number,
): { rows: T[]; total: number } {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const kept = order.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  return { rows: kept.slice(offset, offset + limit), total: kept.length };
}
