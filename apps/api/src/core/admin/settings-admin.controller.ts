import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { AuthedRequest } from '../auth/auth.types.js';
import { Public, RequirePermission } from '../auth/decorators.js';
import { parseBody } from '../auth/schemas.js';
import { DEFAULT_SETTINGS } from '../database/core-data.js';
import { KNOWN_TYPES } from '../files/file-types.js';
import { SettingsService } from '../settings/settings.service.js';
import { BrandingService } from './branding.service.js';

/** Plafond technique de Nginx pour un dépôt (deploy/nginx/nginx.conf) : le paramètre ne peut pas le dépasser. */
export const MAX_FILE_SIZE_CEILING_MB = 200;

/** Types que le serveur sait vérifier et que la liste blanche générale peut admettre (jamais les logiciels, ES-06). */
const GENERAL_EXTENSIONS = Object.entries(KNOWN_TYPES)
  .filter(([, t]) => t.family !== 'software')
  .map(([ext, t]) => ({ extension: ext, family: t.family }));

const patchSchema = z
  .object({
    ministryName: z
      .string()
      .trim()
      .min(3, 'Nom trop court')
      .max(150, 'Nom trop long (150 caractères)'),
    sessionIdleMinutes: z
      .number()
      .int()
      .min(5, 'Au moins 5 minutes')
      .max(480, 'Au plus 480 minutes (8 heures)'),
    maxFileSizeMb: z
      .number()
      .int()
      .min(1, 'Au moins 1 Mo')
      .max(
        MAX_FILE_SIZE_CEILING_MB,
        `Au plus ${MAX_FILE_SIZE_CEILING_MB} Mo (plafond du serveur web)`,
      ),
    allowedExtensions: z
      .array(z.string().regex(/^[a-z0-9]{1,10}$/))
      .min(1, 'Au moins un type de fichier')
      .max(40)
      .refine(
        (list) => list.every((e) => GENERAL_EXTENSIONS.some((g) => g.extension === e)),
        'Type de fichier inconnu ou non autorisé',
      ),
  })
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Rien à modifier');

const SETTING_KEYS = {
  ministryName: 'ministry.name',
  sessionIdleMinutes: 'session.idle_minutes',
  maxFileSizeMb: 'files.max_size_mb',
  allowedExtensions: 'files.allowed_extensions',
} as const;

/** Paramètres du noyau (EF-65) : réservés à l'administrateur, validés par le serveur, effet immédiat. */
@Controller('admin/settings')
@RequirePermission('core.settings.manage')
export class SettingsAdminController {
  constructor(
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(BrandingService) private readonly branding: BrandingService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async current() {
    return {
      ministryName: await this.branding.name(),
      sessionIdleMinutes: await this.settings.getNumber(
        'session.idle_minutes',
        DEFAULT_SETTINGS['session.idle_minutes'] as number,
      ),
      maxFileSizeMb: await this.settings.getNumber(
        'files.max_size_mb',
        DEFAULT_SETTINGS['files.max_size_mb'] as number,
      ),
      allowedExtensions: (
        await this.settings.getJson<string[]>(
          'files.allowed_extensions',
          DEFAULT_SETTINGS['files.allowed_extensions'] as string[],
        )
      ).filter((e) => GENERAL_EXTENSIONS.some((g) => g.extension === e)),
    };
  }

  @Get()
  async get() {
    return {
      ...(await this.current()),
      availableExtensions: GENERAL_EXTENSIONS,
      maxFileSizeCeilingMb: MAX_FILE_SIZE_CEILING_MB,
      logo: await this.branding.adminView(),
    };
  }

  @Patch()
  async update(@Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parseBody(patchSchema, body);
    const before = await this.current();
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const [field, key] of Object.entries(SETTING_KEYS) as [
      keyof typeof SETTING_KEYS,
      string,
    ][]) {
      const value = input[field];
      if (value === undefined) continue;
      if (JSON.stringify(value) === JSON.stringify(before[field])) continue;
      await this.settings.setJson(key, value);
      changes[key] = { from: before[field], to: value };
    }
    if (Object.keys(changes).length) {
      await this.audit.record({
        action: 'settings.updated',
        userId: req.auth!.user.id,
        ipAddress: req.ip,
        objectType: 'setting',
        details: { changes },
      });
    }
    return { ...(await this.current()), logo: await this.branding.adminView() };
  }

  /** Dépose le logo : `multipart/form-data`, champ `file` (PNG ou JPEG, 2 Mo au plus). */
  @Post('logo')
  async uploadLogo(@Req() req: Request & AuthedRequest) {
    return this.branding.replaceLogo(req, req.auth!.user.id, req.ip);
  }

  @Delete('logo')
  @HttpCode(204)
  async removeLogo(@Req() req: AuthedRequest) {
    await this.branding.removeLogo(req.auth!.user.id, req.ip);
  }
}

/** Identité publique (nom, logo) : lue par toutes les pages, y compris la connexion. Aucun secret, aucune donnée d'agent. */
@Controller('branding')
export class BrandingController {
  constructor(@Inject(BrandingService) private readonly branding: BrandingService) {}

  @Get()
  @Public()
  view() {
    return this.branding.publicView();
  }

  @Get('logo')
  @Public()
  async logo(@Res() res: Response) {
    if (!(await this.branding.sendLogo(res)))
      res.status(404).json({ message: 'Aucun logo personnalisé.' });
  }
}
