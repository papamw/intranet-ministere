import { z } from 'zod';

const name = z.string().trim().min(2, 'Nom trop court').max(80, 'Nom trop long (80 caractères)');
const abbreviation = z
  .string()
  .trim()
  .regex(/^[\p{L}\p{N}+#]{2,4}$/u, 'Pictogramme : 2 à 4 caractères (lettres, chiffres, + ou #)')
  .transform((v) => v.toUpperCase());

/** Adresse http ou https seulement : jamais `javascript:` ni `data:` (ES-04). */
const webUrl = z
  .string()
  .trim()
  .max(500, 'Adresse trop longue')
  .refine((v) => {
    try {
      const u = new URL(v);
      return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password;
    } catch {
      return false;
    }
  }, 'Adresse invalide : elle doit commencer par http:// ou https://');

export const APP_STATUSES = ['production', 'test', 'maintenance'] as const;

export const appSchema = z
  .object({
    name,
    abbreviation,
    domainId: z.string().uuid(),
    description: z.string().trim().min(5, 'Description trop courte').max(1000),
    service: z.string().trim().min(2, 'Service responsable requis').max(120),
    url: webUrl,
    guideUrl: webUrl.nullable().optional(),
    status: z.enum(APP_STATUSES).optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
    visible: z.boolean().optional(),
  })
  .strict();

export const appUpdateSchema = appSchema
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

export const listSchema = z.object({ domain: z.string().uuid().optional() });

export const domainSchema = z
  .object({
    name: z.string().trim().min(2, 'Nom trop court').max(60, 'Nom trop long (60 caractères)'),
    sortOrder: z.number().int().min(0).max(1000).optional(),
  })
  .strict();
export const domainUpdateSchema = domainSchema
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

export const IDEA_STATUSES = ['received', 'studying', 'accepted', 'refused'] as const;
export const ideaSchema = z
  .object({
    title: z.string().trim().min(3, 'Titre trop court').max(150, 'Titre trop long'),
    description: z
      .string()
      .trim()
      .min(10, 'Décrivez l’idée en quelques mots')
      .max(1500, 'Texte trop long (1 500 caractères)'),
  })
  .strict();
export const ideaAnswerSchema = z
  .object({
    status: z.enum(IDEA_STATUSES),
    response: z.string().trim().max(1500, 'Réponse trop longue').optional(),
  })
  .strict();
export const ideaListSchema = z.object({
  status: z.enum(IDEA_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
});
