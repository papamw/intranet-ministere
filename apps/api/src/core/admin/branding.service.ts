import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuditService } from '../audit/audit.service.js';
import { DEFAULT_SETTINGS } from '../database/core-data.js';
import { FilesService, type StoredFileView } from '../files/files.service.js';
import { SettingsService } from '../settings/settings.service.js';

export const LOGO_SETTING = 'branding.logo_file_id';
const OWNER = 'core';
/** Logo : PNG ou JPEG seulement (un SVG peut contenir du script), 2 Mo au plus. */
export const LOGO_EXTENSIONS = ['png', 'jpg', 'jpeg'];
export const LOGO_MAX_MB = 2;
const DEFAULT_NAME = DEFAULT_SETTINGS['ministry.name'] as string;

/** Identité visuelle réglable (EF-65) : nom du ministère et logo. Le logo des jetons de design reste la valeur par défaut. */
@Injectable()
export class BrandingService implements OnModuleInit {
  constructor(
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    this.files.registerOwner(OWNER, {
      // Un logo infecté n'est jamais servi (FilesService.send exige un fichier sain) : le logo par défaut reste affiché.
      purged: async (ids) => {
        const current = await this.settings.getJson<string | null>(LOGO_SETTING, null);
        if (current && ids.includes(current)) await this.settings.setJson(LOGO_SETTING, null);
      },
    });
  }

  async name(): Promise<string> {
    const name = await this.settings.getJson<string>('ministry.name', DEFAULT_NAME);
    return typeof name === 'string' && name.trim() ? name : DEFAULT_NAME;
  }

  private async logoFile(): Promise<StoredFileView | null> {
    const id = await this.settings.getJson<string | null>(LOGO_SETTING, null);
    return id ? this.files.get(id) : null;
  }

  /** Ce que les pages publiques savent de l'identité : le nom, et l'adresse du logo s'il est prêt (analysé, sain). */
  async publicView() {
    const logo = await this.logoFile();
    return {
      name: await this.name(),
      logoUrl: logo?.scanStatus === 'clean' ? `/api/branding/logo?v=${logo.id}` : null,
    };
  }

  /** État du logo pour l'administrateur, y compris tant qu'il n'est pas analysé. */
  async adminView() {
    const logo = await this.logoFile();
    return logo ? { name: logo.name, size: logo.size, scanStatus: logo.scanStatus } : null;
  }

  async sendLogo(res: Response): Promise<boolean> {
    const logo = await this.logoFile();
    if (!logo || logo.scanStatus !== 'clean') return false;
    await this.files.send(res, logo.id, logo.name);
    return true;
  }

  /** Remplace le logo : le fichier arrive par le noyau (liste d'extensions, type réel, taille, antivirus). */
  async replaceLogo(req: Request, actorId: string, ip?: string) {
    const received = await this.files.receive(req, {
      ownerModule: OWNER,
      uploadedById: actorId,
      extensions: LOGO_EXTENSIONS,
      maxMb: LOGO_MAX_MB,
    });
    const previous = await this.settings.getJson<string | null>(LOGO_SETTING, null);
    await this.settings.setJson(LOGO_SETTING, received.file.id);
    if (previous) await this.files.remove(previous);
    await this.audit.record({
      action: 'settings.logo_changed',
      userId: actorId,
      ipAddress: ip,
      objectType: 'setting',
      details: { file: received.file.name, sha256: received.file.sha256 },
    });
    return {
      name: received.file.name,
      size: received.file.size,
      scanStatus: received.file.scanStatus,
    };
  }

  async removeLogo(actorId: string, ip?: string) {
    const previous = await this.settings.getJson<string | null>(LOGO_SETTING, null);
    await this.settings.setJson(LOGO_SETTING, null);
    if (previous) await this.files.remove(previous);
    await this.audit.record({
      action: 'settings.logo_removed',
      userId: actorId,
      ipAddress: ip,
      objectType: 'setting',
    });
  }
}
