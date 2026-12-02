import { z } from 'zod';

export const CATEGORIES = ['workstation', 'mail', 'network', 'application', 'other'] as const;
export const URGENCIES = ['normal', 'high'] as const;
export const STATUSES = ['new', 'in_progress', 'waiting_requester', 'resolved', 'closed'] as const;

export type Category = (typeof CATEGORIES)[number];
export type Urgency = (typeof URGENCIES)[number];
export type Status = (typeof STATUSES)[number];

export const createSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, 'Titre trop court (3 caractères au moins)')
      .max(200, 'Titre trop long (200 caractères au plus)'),
    category: z.enum(CATEGORIES, { message: 'Catégorie invalide' }),
    description: z
      .string()
      .trim()
      .min(5, 'Décrivez le problème (5 caractères au moins)')
      .max(5000, 'Description trop longue (5 000 caractères au plus)'),
    urgency: z.enum(URGENCIES, { message: 'Urgence invalide' }).default('normal'),
  })
  .strict();

export const replySchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, 'Le message est vide')
      .max(5000, 'Message trop long (5 000 caractères au plus)'),
    internal: z.boolean().default(false),
  })
  .strict();

export const assignSchema = z.object({ assigneeId: z.string().uuid().nullable() }).strict();

export const statusSchema = z
  .object({ status: z.enum(STATUSES, { message: 'Statut invalide' }) })
  .strict();

export const listSchema = z.object({
  scope: z.enum(['mine', 'all']).default('mine'),
  status: z.enum(STATUSES).optional(),
  category: z.enum(CATEGORIES).optional(),
  urgency: z.enum(URGENCIES).optional(),
  /** `me`, `none` (non attribuées) ou l'identifiant d'un technicien ; réservé à `scope=all`. */
  assignee: z.union([z.enum(['me', 'none']), z.string().uuid()]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
