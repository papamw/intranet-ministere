import { z } from 'zod';

export const listSchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    department: z.string().uuid().optional(),
    page: z.coerce.number().int().min(1).max(1000).default(1),
  })
  .strict();

export const PAGE_SIZE = 25;
