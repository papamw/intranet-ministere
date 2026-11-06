import { z } from 'zod';
import { MAX_BODY_LENGTH } from './sanitize.js';

const title = z
  .string()
  .trim()
  .min(3, 'Titre trop court (3 caractères au moins)')
  .max(200, 'Titre trop long (200 caractères au plus)');
const body = z.string().min(1, 'Le texte est vide').max(MAX_BODY_LENGTH, 'Texte trop long');
const date = z.coerce.date({ message: 'Date invalide' });

export const createPostSchema = z
  .object({ title, body, categoryId: z.string().uuid(), expiresAt: date.nullable().optional() })
  .strict();

export const updatePostSchema = z
  .object({
    title: title.optional(),
    body: body.optional(),
    categoryId: z.string().uuid().optional(),
    expiresAt: date.nullable().optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

export const publishSchema = z
  .object({
    publishAt: date.optional(),
    pinned: z.boolean().optional(),
    expiresAt: date.nullable().optional(),
  })
  .strict();

export const rejectSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, 'Indiquez le motif du refus')
      .max(500, 'Motif trop long (500 caractères au plus)'),
  })
  .strict();

export const restoreSchema = z.object({ expiresAt: date.nullable().optional() }).strict();
export const pinSchema = z.object({ pinned: z.boolean() }).strict();

export const listSchema = z.object({
  category: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

export const statusFilter = z.enum(['draft', 'submitted', 'published', 'rejected', 'archived']);
export const mineSchema = listSchema.extend({ status: statusFilter.optional() });
export const moderationSchema = listSchema.extend({ status: statusFilter.default('submitted') });

export const categorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Nom trop court')
      .max(60, 'Nom trop long (60 caractères au plus)'),
    sortOrder: z.number().int().min(0).max(1000).optional(),
    numbered: z.boolean().optional(),
  })
  .strict();
export const categoryUpdateSchema = categorySchema
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

export const eventSchema = z
  .object({
    title: z.string().trim().min(2, 'Titre trop court').max(150, 'Titre trop long'),
    /** Jour de l'événement, AAAA-MM-JJ. */
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ'),
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure attendue au format HH:MM')
      .nullable()
      .optional(),
    location: z.string().trim().max(120, 'Lieu trop long').nullable().optional(),
  })
  .strict();
export const eventUpdateSchema = eventSchema
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

export const eventListSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});
