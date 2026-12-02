import { z } from 'zod';

export const KINDS = ['law', 'decree', 'order', 'circular', 'procedure', 'guide', 'other'] as const;
export const STATUSES = ['draft', 'in_force', 'repealed'] as const;
export type Kind = (typeof KINDS)[number];
export type Status = (typeof STATUSES)[number];

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide (AAAA-MM-JJ)')
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), 'Date invalide');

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
const reference = z.string().trim().max(120, 'Référence trop longue (120 caractères au plus)');

export const createSchema = z
  .object({
    title,
    kind: z.enum(KINDS, { message: 'Type invalide' }),
    reference: reference.nullable().optional(),
    summary,
    signedOn: date.nullable().optional(),
    effectiveOn: date.nullable().optional(),
    replacesId: z.string().uuid().nullable().optional(),
  })
  .strict();

export const updateSchema = z
  .object({
    title: title.optional(),
    kind: z.enum(KINDS, { message: 'Type invalide' }).optional(),
    reference: reference.nullable().optional(),
    summary: summary.optional(),
    signedOn: date.nullable().optional(),
    effectiveOn: date.nullable().optional(),
    replacesId: z.string().uuid().nullable().optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

export const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  kind: z.enum(KINDS).optional(),
  status: z.enum(STATUSES).optional(),
  year: z.coerce.number().int().min(1900).max(2200).optional(),
  /** `all` : un responsable voit aussi les brouillons. */
  scope: z.enum(['published', 'all']).default('published'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
