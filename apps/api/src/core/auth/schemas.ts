import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { MIN_PASSWORD_LENGTH } from './password.service.js';

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Identifiant requis').max(254),
  password: z.string().min(1, 'Mot de passe requis').max(128),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Mot de passe actuel requis').max(128),
  newPassword: z
    .string()
    .min(
      MIN_PASSWORD_LENGTH,
      `Le mot de passe doit comporter au moins ${MIN_PASSWORD_LENGTH} caractères`,
    )
    .max(128, 'Le mot de passe ne doit pas dépasser 128 caractères')
    .refine((p) => p.trim().length > 0, 'Le mot de passe ne peut pas être vide'),
});

/** Valide une entrée par schéma (ES-04) ; l'erreur 400 indique champ par champ ce qui ne va pas. */
export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  throw new BadRequestException({
    statusCode: 400,
    message: 'Données invalides',
    errors: result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
  });
}
