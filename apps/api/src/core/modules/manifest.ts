import { z } from 'zod';

/** Préfixes de routes réservés au noyau : aucun module ne peut les prendre. */
export const RESERVED_MODULE_IDS = [
  'auth',
  'menu',
  'health',
  'core',
  'notifications',
  'home-blocks',
  'search',
];

const semverRe = /^\d+\.\d+\.\d+$/;
const roleCode = z.string().regex(/^[a-z][a-z-]*$/);

/**
 * Manifeste d'un module (cahier des charges, section 3, « Contrat d'un module »).
 * Un module est un dossier `src/modules/<id>/` qui contient `manifest.ts` (ce contrat) et,
 * s'il a des routes, `module.ts` (module NestJS en export par défaut).
 *
 * Points d'extension déjà portés par le manifeste : identité, rangée d'onglet, droits, audit.
 * Les autres (recherche, notifications, blocs d'accueil, paramètres) arrivent avec les phases qui les utilisent,
 * sous une nouvelle version mineure du contrat.
 */
export const manifestSchema = z
  .object({
    /** Identifiant : sert de préfixe aux routes (`/api/<id>/`), aux permissions et aux tables. */
    id: z
      .string()
      .regex(/^[a-z][a-z0-9-]{1,30}$/, 'identifiant en minuscules, chiffres et tirets')
      .refine((id) => !RESERVED_MODULE_IDS.includes(id), 'identifiant réservé au noyau'),
    name: z.string().min(1).max(80),
    description: z.string().max(300).optional(),
    version: z.string().regex(semverRe, 'version x.y.z'),
    /** Version minimale du noyau exigée. */
    minCoreVersion: z.string().regex(semverRe, 'version x.y.z'),
    /** Route de la page dans l'interface. */
    route: z.string().regex(/^\/[a-z0-9\-/]*$/),
    row: z.enum(['main', 'complementary']),
    order: z.number().int(),
    /** Module du noyau : ne peut pas être désactivé (EF-61). */
    core: z.boolean().default(false),
    /** Emplacement réservé : visible dans le menu mais désactivé, « bientôt disponible ». */
    comingSoon: z.boolean().default(false),
    defaultEnabled: z.boolean().default(true),
    /** Rôles destinataires à l'installation ; vide = tous les agents. L'administrateur voit toujours tout. */
    defaultRoles: z.array(roleCode).default([]),
    /** Permissions `<id>.<action>` et rôles qui les reçoivent par défaut. */
    permissions: z
      .record(z.string().regex(/^[a-z][a-z0-9-]*\.[a-z][a-z0-9.-]*$/), z.array(roleCode))
      .default({}),
    /** Types de notification que le module émet : `<id>.<événement>` et le libellé affiché dans l'administration (EF-05). */
    notificationTypes: z
      .array(
        z.object({
          type: z.string().regex(/^[a-z][a-z0-9-]*\.[a-z][a-z0-9.-]*$/),
          label: z.string().min(1).max(120),
        }),
      )
      .default([]),
    /** Blocs que la page d'accueil affiche tant que le module est actif (EF-14). */
    homeBlocks: z
      .array(
        z.object({
          id: z.string().regex(/^[a-z][a-z0-9-]*$/),
          title: z.string().min(1).max(80),
          order: z.number().int(),
          /** Colonne principale (large) ou latérale de l'accueil. */
          column: z.enum(['main', 'side']),
        }),
      )
      .default([]),
    /** Actions que le module écrit au journal d'audit. */
    auditActions: z.array(z.string()).default([]),
    /** Un module ne dépend que du noyau (EM-01). */
    dependencies: z.array(z.literal('core')).default([]),
  })
  .strict()
  .superRefine((m, ctx) => {
    for (const permission of Object.keys(m.permissions)) {
      if (!permission.startsWith(`${m.id}.`)) {
        ctx.addIssue({
          code: 'custom',
          message: `permission « ${permission} » : préfixe « ${m.id}. » attendu`,
        });
      }
    }
    for (const { type } of m.notificationTypes) {
      if (!type.startsWith(`${m.id}.`)) {
        ctx.addIssue({
          code: 'custom',
          message: `type de notification « ${type} » : préfixe « ${m.id}. » attendu`,
        });
      }
    }
    if (m.comingSoon && (m.defaultEnabled || m.core)) {
      ctx.addIssue({
        code: 'custom',
        message: 'un module « bientôt disponible » est désactivé et hors noyau',
      });
    }
  });

export type ModuleManifest = z.output<typeof manifestSchema>;
export type ModuleManifestInput = z.input<typeof manifestSchema>;

/** Aide de typage pour `manifest.ts` : `export default defineModule({ ... })`. */
export const defineModule = (manifest: ModuleManifestInput): ModuleManifestInput => manifest;
