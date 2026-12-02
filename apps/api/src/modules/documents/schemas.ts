import { z } from 'zod';

const name = z
  .string()
  .trim()
  .min(1, 'Nom obligatoire')
  .max(200)
  .refine(
    // eslint-disable-next-line no-control-regex
    (n) => !/[\\/\u0000-\u001f]/.test(n),
    'Caractères interdits : / \\ et caractères de contrôle',
  )
  .refine((n) => n !== '.' && n !== '..', 'Nom invalide');

const uuidList = z
  .string()
  .max(10_000)
  .optional()
  .transform((s) =>
    s
      ? s
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean)
      : [],
  )
  .pipe(z.array(z.string().uuid()).max(200));

export const accessLevel = z.enum(['ministry', 'department', 'restricted']);

/** Champs texte envoyés avec le fichier (multipart). */
export const uploadFieldsSchema = z.object({
  folderId: z
    .string()
    .uuid()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  accessLevel: accessLevel.optional(),
  restrictedUsers: uuidList,
  restrictedDepartments: uuidList,
  /** Confirmation : un fichier du même nom existe, le dépôt en devient une nouvelle version (EF-36). */
  replace: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const nameCheckSchema = z.object({
  name,
  folderId: z.string().uuid().optional(),
});

export const listSchema = z.object({
  folderId: z.string().uuid().optional(),
  type: z.enum(['all', 'document', 'spreadsheet', 'presentation', 'data']).default('all'),
  sort: z.enum(['name', 'type', 'size', 'owner', 'updatedAt', 'access']).default('updatedAt'),
  order: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  /** EF-31 : pagination de 25 lignes. */
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const mineSchema = listSchema.omit({ folderId: true });

const grants = z.object({
  users: z.array(z.string().uuid()).max(200).default([]),
  departments: z.array(z.string().uuid()).max(50).default([]),
});

export const updateFileSchema = z
  .object({
    name: name.optional(),
    /** `null` : à la racine de l'espace. */
    folderId: z.string().uuid().nullable().optional(),
    accessLevel: accessLevel.optional(),
    restricted: grants.optional(),
  })
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

export const createFolderSchema = z.object({
  name,
  parentId: z.string().uuid().nullable().optional(),
});

export const updateFolderSchema = z
  .object({ name: name.optional(), parentId: z.string().uuid().nullable().optional() })
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

export const spaceSchema = z.object({
  name: z.string().trim().min(1).max(120),
  departmentId: z.string().uuid().nullable().default(null),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});

export const updateSpaceSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    sortOrder: z.number().int().min(0).max(1000).optional(),
    active: z.boolean().optional(),
  })
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

export const contributorsSchema = z.object({
  userIds: z.array(z.string().uuid()).max(200),
});

export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
