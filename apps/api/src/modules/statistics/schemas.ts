import { z } from 'zod';

export const KINDS = ['report', 'yearbook', 'bulletin', 'table', 'note', 'other'] as const;
export type Kind = (typeof KINDS)[number];

const title = z
  .string()
  .trim()
  .min(3, 'Titre trop court (3 caractères au moins)')
  .max(250, 'Titre trop long (250 caractères au plus)');
const summary = z
  .string()
  .trim()
  .min(5, 'Résumé trop court (5 caractères au moins)')
  .max(3000, 'Résumé trop long (3 000 caractères au plus)');
const kind = z.enum(KINDS, { message: 'Type invalide' });
const year = z
  .number()
  .int('Année invalide')
  .min(1900, 'Année invalide')
  .max(2200, 'Année invalide');

export const createSchema = z
  .object({ title, kind, summary, year: year.nullable().optional() })
  .strict();

export const updateSchema = z
  .object({
    title: title.optional(),
    kind: kind.optional(),
    summary: summary.optional(),
    year: year.nullable().optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

export const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  kind: z.enum(KINDS).optional(),
  year: z.coerce.number().int().min(1900).max(2200).optional(),
  /** `drafts` : réservé aux responsables. */
  scope: z.enum(['published', 'drafts']).default('published'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

export const managerSchema = z.object({ userId: z.string().uuid('Agent invalide') }).strict();

/** Sans recherche (ou moins de 2 caractères), la réponse est vide : on ne liste pas tous les agents. */
export const candidatesSchema = z.object({ q: z.string().trim().max(100).default('') });
