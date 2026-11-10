import { z } from 'zod';

const name = z.string().trim().min(2, 'Nom trop court').max(80, 'Nom trop long (80 caractères)');
const abbreviation = z
  .string()
  .trim()
  .regex(/^[\p{L}\p{N}+#]{2,4}$/u, 'Pictogramme : 2 à 4 caractères (lettres, chiffres, + ou #)')
  .transform((v) => v.toUpperCase());
const platforms = z
  .array(z.string().trim().min(2).max(30))
  .min(1, 'Indiquez au moins une plateforme')
  .max(8)
  .transform((p) => [...new Set(p)]);

export const toolSchema = z
  .object({
    name,
    abbreviation,
    categoryId: z.string().uuid(),
    description: z.string().trim().min(5, 'Description trop courte').max(1000),
    platforms,
    featured: z.boolean().optional(),
  })
  .strict();

export const toolUpdateSchema = toolSchema
  .partial()
  .extend({ active: z.boolean().optional() })
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

export const listSchema = z.object({ category: z.string().uuid().optional() });

/** Numéro de version saisi avec le fichier : lettres, chiffres, points, tirets. */
export const versionSchema = z
  .string()
  .trim()
  .regex(/^[0-9A-Za-z][0-9A-Za-z.+_-]{0,29}$/, 'Version invalide (ex. 1.4.2)');

export const categorySchema = z
  .object({
    name: z.string().trim().min(2, 'Nom trop court').max(60, 'Nom trop long (60 caractères)'),
    sortOrder: z.number().int().min(0).max(1000).optional(),
  })
  .strict();
export const categoryUpdateSchema = categorySchema
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

export const REQUEST_STATUSES = ['received', 'studying', 'accepted', 'refused'] as const;
export const requestSchema = z
  .object({
    title: z.string().trim().min(3, 'Intitulé trop court').max(150, 'Intitulé trop long'),
    justification: z
      .string()
      .trim()
      .min(10, 'Expliquez le besoin en quelques mots')
      .max(1500, 'Texte trop long (1 500 caractères)'),
  })
  .strict();
export const requestAnswerSchema = z
  .object({
    status: z.enum(REQUEST_STATUSES),
    response: z.string().trim().max(1500, 'Réponse trop longue').optional(),
  })
  .strict();
export const requestListSchema = z.object({
  status: z.enum(REQUEST_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
});
