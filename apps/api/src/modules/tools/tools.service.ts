import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuditService } from '../../core/audit/audit.service.js';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { FilesService, type StoredFileView } from '../../core/files/files.service.js';
import { NotificationService } from '../../core/notifications/notification.service.js';
import { SettingsService } from '../../core/settings/settings.service.js';
import type { ToolsTool, ToolsVersion } from '../../generated/prisma/client.js';
import { CategoriesService } from './categories.service.js';
import { versionSchema } from './schemas.js';

const OWNER = 'tools';
/** Formats de logiciels acceptés (le noyau en vérifie le type réel) : jamais ouverts aux autres modules (ES-06). */
export const TOOL_EXTENSIONS = ['exe', 'msi', 'zip', '7z', 'deb', 'rpm', 'iso'];
/** Plafond par défaut d'un fichier d'outil, égal au plafond technique de Nginx (200 Mo). */
export const DEFAULT_TOOL_MAX_MB = 200;

export interface Actor {
  id: string;
  /** Droit `tools.manage` (administrateur). */
  manage: boolean;
}
export interface Meta {
  ip?: string;
}

const today = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

@Injectable()
export class ToolsService implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(CategoriesService) private readonly categories: CategoriesService,
  ) {}

  onModuleInit() {
    this.files.registerOwner(OWNER, {
      scanned: (f) => this.onScanned(f),
      purged: (ids) => this.onPurged(ids),
    });
  }

  private record(
    action: string,
    actor: Actor,
    meta: Meta,
    objectId: string,
    details: Record<string, unknown>,
  ) {
    return this.audit.record({
      action: `tools.${action}`,
      userId: actor.id || undefined,
      ipAddress: meta.ip,
      objectType: 'tool',
      objectId,
      details,
    });
  }

  private versionView(v: ToolsVersion, full: boolean) {
    return {
      id: v.id,
      version: v.version,
      name: v.name,
      size: Number(v.sizeBytes),
      sha256: v.sha256,
      publishedAt: v.publishedAt,
      // L'état d'analyse n'est montré qu'à l'administrateur : un agent ne voit que des versions saines.
      ...(full ? { scanStatus: v.scanStatus } : {}),
    };
  }

  private toolView(t: ToolsTool & { versions: ToolsVersion[] }, actor: Actor, downloads?: number) {
    const visible = actor.manage ? t.versions : t.versions.filter((v) => v.scanStatus === 'clean');
    const sorted = [...visible].sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
    return {
      id: t.id,
      name: t.name,
      abbreviation: t.abbreviation,
      categoryId: t.categoryId,
      description: t.description,
      platforms: t.platforms,
      featured: t.featured,
      active: t.active,
      latest: sorted[0] ? this.versionView(sorted[0], actor.manage) : null,
      ...(actor.manage ? { downloads: downloads ?? 0 } : {}),
    };
  }

  private async downloadsOf(ids: string[]) {
    const rows = await this.prisma.toolsUsage.groupBy({
      by: ['toolId'],
      where: { toolId: { in: ids } },
      _sum: { count: true },
    });
    return new Map(rows.map((r) => [r.toolId, r._sum.count ?? 0]));
  }

  async list(actor: Actor, category?: string) {
    const tools = await this.prisma.toolsTool.findMany({
      where: {
        ...(actor.manage ? {} : { active: true }),
        ...(category ? { categoryId: category } : {}),
      },
      include: { versions: true },
      orderBy: [{ featured: 'desc' }, { name: 'asc' }],
    });
    const downloads = actor.manage ? await this.downloadsOf(tools.map((t) => t.id)) : undefined;
    return { items: tools.map((t) => this.toolView(t, actor, downloads?.get(t.id))) };
  }

  private async load(id: string, actor: Actor) {
    const tool = await this.prisma.toolsTool.findUnique({
      where: { id },
      include: { versions: true },
    });
    if (!tool || (!tool.active && !actor.manage)) throw new NotFoundException('Outil introuvable.');
    return tool;
  }

  async get(id: string, actor: Actor) {
    const tool = await this.load(id, actor);
    const downloads = actor.manage ? (await this.downloadsOf([id])).get(id) : undefined;
    const visible = actor.manage
      ? tool.versions
      : tool.versions.filter((v) => v.scanStatus === 'clean');
    return {
      ...this.toolView(tool, actor, downloads),
      versions: [...visible]
        .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
        .map((v) => this.versionView(v, actor.manage)),
    };
  }

  private async assertCategory(categoryId: string) {
    if (!(await this.categories.find(categoryId)))
      throw new BadRequestException('Catégorie inconnue.');
  }

  private async withFeatured<T>(
    featured: boolean | undefined,
    keepId: string | null,
    run: (db: Pick<PrismaClient, 'toolsTool'>) => Promise<T>,
  ): Promise<T> {
    if (!featured) return run(this.prisma);
    // Un seul pack recommandé à la fois (EF-43) : la mise en avant des autres est retirée dans la même transaction.
    return this.prisma.$transaction(async (tx) => {
      await tx.toolsTool.updateMany({
        where: { featured: true, ...(keepId ? { id: { not: keepId } } : {}) },
        data: { featured: false },
      });
      return run(tx);
    });
  }

  async create(
    input: {
      name: string;
      abbreviation: string;
      categoryId: string;
      description: string;
      platforms: string[];
      featured?: boolean;
    },
    actor: Actor,
    meta: Meta,
  ) {
    await this.assertCategory(input.categoryId);
    try {
      const created = await this.withFeatured(input.featured, null, (db) =>
        db.toolsTool.create({ data: input, include: { versions: true } }),
      );
      await this.record('created', actor, meta, created.id, { name: created.name });
      return this.toolView(created, actor, 0);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new ConflictException('Un outil porte déjà ce nom.');
      throw e;
    }
  }

  async update(
    id: string,
    input: Partial<{
      name: string;
      abbreviation: string;
      categoryId: string;
      description: string;
      platforms: string[];
      featured: boolean;
      active: boolean;
    }>,
    actor: Actor,
    meta: Meta,
  ) {
    await this.load(id, actor);
    if (input.categoryId) await this.assertCategory(input.categoryId);
    // Un outil retiré du catalogue ne reste pas le pack recommandé.
    const data = input.active === false ? { ...input, featured: false } : input;
    try {
      const updated = await this.withFeatured(data.featured, id, (db) =>
        db.toolsTool.update({ where: { id }, data, include: { versions: true } }),
      );
      await this.record(
        input.active === false ? 'retired' : input.active === true ? 'restored' : 'updated',
        actor,
        meta,
        id,
        { name: updated.name, fields: Object.keys(input) },
      );
      return this.toolView(updated, actor, (await this.downloadsOf([id])).get(id));
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new ConflictException('Un outil porte déjà ce nom.');
      throw e;
    }
  }

  /**
   * Reçoit le fichier d'une nouvelle version (ES-06). Réservé à l'administrateur par la route ; l'empreinte est celle
   * que le serveur a calculée sur le flux reçu.
   */
  async addVersion(id: string, req: Request, actor: Actor, meta: Meta) {
    const tool = await this.load(id, actor);
    const maxMb = await this.settings.getNumber('tools.max_size_mb', DEFAULT_TOOL_MAX_MB);
    const received = await this.files.receive(req, {
      ownerModule: OWNER,
      uploadedById: actor.id,
      extensions: TOOL_EXTENSIONS,
      maxMb,
    });
    const file = received.file;
    try {
      const parsed = versionSchema.safeParse(received.fields['version']);
      if (!parsed.success) throw new BadRequestException(parsed.error.issues[0]!.message);
      const created = await this.prisma.toolsVersion.create({
        data: {
          toolId: tool.id,
          version: parsed.data,
          storedFileId: file.id,
          name: file.name,
          extension: file.extension,
          sizeBytes: BigInt(file.size),
          sha256: file.sha256,
          scanStatus: file.scanStatus,
          uploadedById: actor.id,
        },
      });
      await this.record('version_added', actor, meta, tool.id, {
        name: tool.name,
        version: created.version,
        sha256: created.sha256,
        file: file.name,
      });
      return this.versionView(created, true);
    } catch (e) {
      await this.files.remove(file.id);
      if ((e as { code?: string }).code === 'P2002')
        throw new ConflictException('Cette version existe déjà pour cet outil.');
      throw e;
    }
  }

  async removeVersion(id: string, versionId: string, actor: Actor, meta: Meta) {
    const v = await this.prisma.toolsVersion.findFirst({ where: { id: versionId, toolId: id } });
    if (!v) throw new NotFoundException('Version introuvable.');
    await this.prisma.toolsVersion.delete({ where: { id: v.id } });
    await this.files.remove(v.storedFileId);
    await this.record('version_removed', actor, meta, id, { version: v.version, sha256: v.sha256 });
  }

  /** Sert la version demandée, ou la plus récente saine (EF-41). 404 pour tout ce qui n'est pas sain. */
  async download(
    id: string,
    versionId: string | undefined,
    res: Response,
    actor: Actor,
    meta: Meta,
  ) {
    const tool = await this.load(id, { ...actor, manage: false });
    const versions = tool.versions
      .filter((v) => v.scanStatus === 'clean' && (!versionId || v.id === versionId))
      .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
    const v = versions[0];
    if (!v) throw new NotFoundException('Aucune version disponible.');
    await this.files.send(res, v.storedFileId, v.name);
    await this.prisma.toolsUsage.upsert({
      where: { toolId_day: { toolId: tool.id, day: today() } },
      create: { toolId: tool.id, day: today(), count: 1 },
      update: { count: { increment: 1 } },
    });
    await this.record('downloaded', actor, meta, tool.id, {
      name: tool.name,
      version: v.version,
      sha256: v.sha256,
    });
  }

  async onScanned(stored: StoredFileView) {
    const v = await this.prisma.toolsVersion.findUnique({ where: { storedFileId: stored.id } });
    if (!v) return;
    await this.prisma.toolsVersion.update({
      where: { id: v.id },
      data: { scanStatus: stored.scanStatus },
    });
    if (stored.scanStatus === 'infected') {
      await this.notifications.notifyUsers('tools.quarantined', [stored.uploadedById], {
        content: `Le fichier « ${v.name} » (version ${v.version}) a été mis en quarantaine : l’analyse antivirus a détecté une menace. Il n’est pas proposé au téléchargement.`,
        link: '/outils',
      });
    }
  }

  async onPurged(storedIds: string[]) {
    await this.prisma.toolsVersion.deleteMany({ where: { storedFileId: { in: storedIds } } });
  }
}
