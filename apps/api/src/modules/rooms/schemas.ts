import { z } from 'zod';

export const EQUIPMENT = ['projector', 'videoconference', 'whiteboard', 'phone'] as const;

const text = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label} trop court (${min} caractères au moins)`)
    .max(max, `${label} trop long (${max} caractères au plus)`);

export const roomSchema = z
  .object({
    name: text(2, 80, 'Nom'),
    building: text(1, 80, 'Bâtiment'),
    floor: z.string().trim().max(30).default(''),
    capacity: z.number().int().min(1, 'Capacité : 1 au moins').max(500, 'Capacité : 500 au plus'),
    equipment: z.array(z.enum(EQUIPMENT)).max(EQUIPMENT.length).default([]),
    active: z.boolean().optional(),
  })
  .strict();

export const roomUpdateSchema = roomSchema
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Rien à modifier');

const instant = z.string().datetime({ message: 'Date et heure invalides' });

export const bookingSchema = z
  .object({
    roomId: z.string().uuid(),
    title: text(3, 150, 'Objet'),
    startsAt: instant,
    endsAt: instant,
    attendees: z.number().int().min(1, 'Au moins 1 participant'),
  })
  .strict();

export const bookingUpdateSchema = bookingSchema
  .omit({ roomId: true })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Rien à modifier');

export const cancelSchema = z.object({ reason: z.string().trim().max(300).optional() }).strict();

export const availabilitySchema = z
  .object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date : AAAA-MM-JJ')
      .optional(),
  })
  .strict();
