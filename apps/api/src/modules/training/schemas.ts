import { z } from 'zod';

export const MODES = ['onsite', 'remote'] as const;

const text = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label} trop court (${min} caractères au moins)`)
    .max(max, `${label} trop long (${max} caractères au plus)`);
const optionalText = (max: number) => z.string().trim().max(max).default('');

export const courseSchema = z
  .object({
    title: text(3, 150, 'Titre'),
    description: text(5, 5000, 'Description'),
    audience: optionalText(200),
    duration: optionalText(60),
    mode: z.enum(MODES, { message: 'Mode invalide' }).default('onsite'),
    location: optionalText(150),
    instructor: optionalText(120),
    theme: optionalText(60),
    active: z.boolean().optional(),
  })
  .strict();

export const courseUpdateSchema = courseSchema
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Rien à modifier');

const instant = z.string().datetime({ message: 'Date et heure invalides' });

export const sessionSchema = z
  .object({
    startsAt: instant,
    endsAt: instant,
    capacity: z.number().int().min(1, 'Capacité : 1 au moins').max(1000),
    deadline: instant,
  })
  .strict();

export const sessionUpdateSchema = sessionSchema
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Rien à modifier');

export const listSchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    theme: z.string().trim().max(60).optional(),
    page: z.coerce.number().int().min(1).max(1000).default(1),
  })
  .strict();

export const attendanceSchema = z
  .object({
    entries: z
      .array(
        z.object({ userId: z.string().uuid(), status: z.enum(['present', 'absent']) }).strict(),
      )
      .min(1)
      .max(1000),
  })
  .strict();

export const PAGE_SIZE = 20;
