import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
import type { DocumentationText } from '../../generated/prisma/client.js';
import { matchIds } from '../../core/search/text-match.js';
import type { Kind, Status } from './schemas.js';

const OWNER = 'documentation';
export const MANAGE = 'documentation.manage';

export interface Actor {
  id: string;
  name: string;
  permissions: string[];
}
export interface Meta {
  ip?: string;
}
export interface ListQuery {
  q?: string;
  kind?: Kind;
  status?: Status;
  year?: number;
  scope: 'published' | 'all';
  page: number;
  pageSize: number;
}
export interface TextInput {
  title?: string;
  kind?: Kind;
  reference?: string | null;
  summary?: string;
  signedOn?: string | null;
  effectiveOn?: string | null;
  replacesId?: string | null;
}

const isManager = (a: Actor) => a.permissions.includes(MANAGE);
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const toDate = (s: string | null | undefined) => (s ? new Date(`${s}T00:00:00Z`) : null);
const blank = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);

/**
 * Documentation : textes officiels et procédures (DOC-01 à DOC-07). Les lecteurs ne voient que les textes publiés
 * (en vigueur ou abrogés) et leur fichier une fois analysé ; un brouillon répond 404 à un lecteur.
 */
@Injectable()
export class DocumentationService implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
  ) {}

  onModuleInit() {
    this.files.registerOwner(OWNER, {
      scanned: (f) => this.onScanned(f),
      purged: (ids) => this.onPurged(ids),
    });
  }

  private async record(
    action: string,
    actor: Actor,
    meta: Meta,
    id: string,
    details?: Record<string, unknown>,
  ) {
    await this.audit.record({
      action: `documentation.${action}`,
      userId: actor.id,
      ipAddress: meta.ip,
      objectType: 'documentation',
      objectId: id,
      details,
    });
  }

  // ------------------------------------------------------------------ présentation

  private brief(t: Pick<DocumentationText, 'id' | 'title' | 'reference' | 'status'>) {
    return { id: t.id, title: t.title, reference: t.reference, status: t.status as Status };
  }

  private fileView(t: DocumentationText, manager: boolean) {
    if (!t.storedFileId || !t.fileName) return null;
    // Un lecteur ne voit le fichier qu'une fois analysé ; le responsable voit aussi son état.
    if (!manager && t.scanStatus !== 'clean') return null;
    return {
      name: t.fileName,
      extension: t.fileExtension ?? '',
      size: Number(t.fileSize ?? 0),
      ...(manager ? { scanStatus: t.scanStatus ?? 'pending' } : {}),
    };
  }

  private summary(t: DocumentationText, manager: boolean) {
    return {
      id: t.id,
      title: t.title,
      kind: t.kind as Kind,
      reference: t.reference,
      summary: t.summary,
      signedOn: day(t.signedOn),
      effectiveOn: day(t.effectiveOn),
      status: t.status as Status,
      publishedAt: t.publishedAt?.toISOString() ?? null,
      updatedAt: t.updatedAt.toISOString(),
      file: this.fileView(t, manager),
    };
  }

  private async load(id: string, actor: Actor): Promise<DocumentationText> {
    const t = await this.prisma.documentationText.findUnique({ where: { id } });
    if (!t || (t.status === 'draft' && !isManager(actor))) {
      throw new NotFoundException('Texte introuvable.');
    }
    return t;
  }

  private requireManager(actor: Actor) {
    if (!isManager(actor))
      throw new ForbiddenException('Réservé aux responsables de la documentation.');
  }

  // ------------------------------------------------------------------ lecture

  async list(actor: Actor, q: ListQuery) {
    if (q.scope === 'all') this.requireManager(actor);
    const manager = isManager(actor);
    const where: Record<string, unknown> = {};
    const and: Record<string, unknown>[] = [];
    if (!(manager && q.scope === 'all')) where.status = { in: ['in_force', 'repealed'] };
    if (q.status) {
      if (q.status === 'draft' && !(manager && q.scope === 'all')) {
        return { items: [], total: 0, page: q.page, pageSize: q.pageSize };
      }
      where.status = q.status;
    }
    if (q.kind) where.kind = q.kind;
    if (q.year) {
      const from = new Date(Date.UTC(q.year, 0, 1));
      const to = new Date(Date.UTC(q.year + 1, 0, 1));
      and.push({
        OR: [{ signedOn: { gte: from, lt: to } }, { effectiveOn: { gte: from, lt: to } }],
      });
    }
    if (q.q) {
      const ids = await matchIds(
        this.prisma,
        { table: 'documentation_texts', columns: ['title', 'reference', 'summary'] },
        q.q,
      );
      and.push({ id: { in: ids } });
    }
    if (and.length) where.AND = and;
    const [total, rows] = await Promise.all([
      this.prisma.documentationText.count({ where }),
      this.prisma.documentationText.findMany({
        where,
        orderBy: [{ effectiveOn: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return {
      items: rows.map((t) => this.summary(t, manager)),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  /** Années présentes, pour le filtre. */
  async years(actor: Actor) {
    const manager = isManager(actor);
    const rows = await this.prisma.documentationText.findMany({
      where: manager ? {} : { status: { in: ['in_force', 'repealed'] } },
      select: { signedOn: true, effectiveOn: true },
    });
    const years = new Set<number>();
    for (const r of rows) {
      if (r.signedOn) years.add(r.signedOn.getUTCFullYear());
      if (r.effectiveOn) years.add(r.effectiveOn.getUTCFullYear());
    }
    return { items: [...years].sort((a, b) => b - a) };
  }

  async detail(id: string, actor: Actor) {
    const t = await this.load(id, actor);
    const manager = isManager(actor);
    const visible = manager ? {} : { status: { in: ['in_force', 'repealed'] as Status[] } };
    const [replaces, replacedBy] = await Promise.all([
      t.replacesId
        ? this.prisma.documentationText.findFirst({ where: { id: t.replacesId, ...visible } })
        : null,
      this.prisma.documentationText.findFirst({ where: { replacesId: t.id, ...visible } }),
    ]);
    return {
      ...this.summary(t, manager),
      ...(manager ? { downloads: t.downloads } : {}),
      replaces: replaces ? this.brief(replaces) : null,
      replacedBy: replacedBy ? this.brief(replacedBy) : null,
      abilities: { manage: manager },
    };
  }

  // ------------------------------------------------------------------ gestion

  private async checkReplaces(replacesId: string | null | undefined, selfId?: string) {
    if (!replacesId) return;
    if (replacesId === selfId)
      throw new BadRequestException('Un texte ne peut pas se remplacer lui-même.');
    const target = await this.prisma.documentationText.findUnique({ where: { id: replacesId } });
    if (!target) throw new BadRequestException('Le texte à remplacer n’existe pas.');
    // Pas de boucle : le texte remplacé ne doit pas déjà dépendre de celui-ci.
    let cursor: string | null = target.replacesId;
    for (let hops = 0; cursor && hops < 50; hops++) {
      if (cursor === selfId) throw new BadRequestException('Ce remplacement formerait une boucle.');
      cursor =
        (await this.prisma.documentationText.findUnique({ where: { id: cursor } }))?.replacesId ??
        null;
    }
  }

  async create(
    actor: Actor,
    input: Required<Pick<TextInput, 'title' | 'kind' | 'summary'>> & TextInput,
    meta: Meta,
  ) {
    this.requireManager(actor);
    await this.checkReplaces(input.replacesId);
    const t = await this.prisma.documentationText.create({
      data: {
        title: input.title,
        kind: input.kind,
        summary: input.summary,
        reference: blank(input.reference),
        signedOn: toDate(input.signedOn),
        effectiveOn: toDate(input.effectiveOn),
        replacesId: input.replacesId ?? null,
        createdById: actor.id,
      },
    });
    await this.record('created', actor, meta, t.id, { title: t.title, kind: t.kind });
    return this.detail(t.id, actor);
  }

  async update(id: string, actor: Actor, input: TextInput, meta: Meta) {
    this.requireManager(actor);
    const t = await this.load(id, actor);
    if (input.replacesId !== undefined) await this.checkReplaces(input.replacesId, id);
    await this.prisma.documentationText.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
        ...(input.reference !== undefined ? { reference: blank(input.reference) } : {}),
        ...(input.signedOn !== undefined ? { signedOn: toDate(input.signedOn) } : {}),
        ...(input.effectiveOn !== undefined ? { effectiveOn: toDate(input.effectiveOn) } : {}),
        ...(input.replacesId !== undefined ? { replacesId: input.replacesId } : {}),
      },
    });
    await this.record('updated', actor, meta, id, { fields: Object.keys(input), status: t.status });
    return this.detail(id, actor);
  }

  async publish(id: string, actor: Actor, meta: Meta) {
    this.requireManager(actor);
    const t = await this.load(id, actor);
    if (t.status !== 'draft') throw new ConflictException('Seul un brouillon peut être publié.');
    if (!t.storedFileId)
      throw new ConflictException('Joignez le fichier du texte avant de le publier.');
    if (t.scanStatus === 'pending' || t.scanStatus === null) {
      throw new ConflictException(
        'Le fichier est en cours d’analyse antivirus : réessayez dans un instant.',
      );
    }
    if (t.scanStatus !== 'clean') {
      throw new ConflictException('Le fichier n’a pas passé l’analyse antivirus : remplacez-le.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.documentationText.update({
        where: { id },
        data: { status: 'in_force', publishedAt: new Date() },
      });
      if (t.replacesId) {
        await tx.documentationText.updateMany({
          where: { id: t.replacesId, status: 'in_force' },
          data: { status: 'repealed' },
        });
      }
    });
    await this.record('published', actor, meta, id, {
      title: t.title,
      ...(t.replacesId ? { replaces: t.replacesId } : {}),
    });
    return this.detail(id, actor);
  }

  async repeal(id: string, actor: Actor, meta: Meta) {
    this.requireManager(actor);
    const t = await this.load(id, actor);
    if (t.status !== 'in_force')
      throw new ConflictException('Seul un texte en vigueur peut être abrogé.');
    await this.prisma.documentationText.update({ where: { id }, data: { status: 'repealed' } });
    await this.record('repealed', actor, meta, id, { title: t.title });
    return this.detail(id, actor);
  }

  async unpublish(id: string, actor: Actor, meta: Meta) {
    this.requireManager(actor);
    const t = await this.load(id, actor);
    if (t.status === 'draft') throw new ConflictException('Ce texte est déjà un brouillon.');
    await this.prisma.documentationText.update({
      where: { id },
      data: { status: 'draft', publishedAt: null },
    });
    await this.record('unpublished', actor, meta, id, { title: t.title, from: t.status });
    return this.detail(id, actor);
  }

  async remove(id: string, actor: Actor, meta: Meta) {
    this.requireManager(actor);
    const t = await this.load(id, actor);
    if (t.status !== 'draft') {
      throw new ConflictException(
        'Seul un brouillon peut être supprimé : remettez d’abord le texte en brouillon.',
      );
    }
    await this.prisma.documentationText.delete({ where: { id } });
    // Les textes qui devaient le remplacer n'ont plus de cible.
    await this.prisma.documentationText.updateMany({
      where: { replacesId: id },
      data: { replacesId: null },
    });
    if (t.storedFileId) await this.files.remove(t.storedFileId);
    await this.record('deleted', actor, meta, id, { title: t.title });
  }

  // ------------------------------------------------------------------ fichier

  async addFile(id: string, req: Request, actor: Actor, meta: Meta) {
    this.requireManager(actor);
    const t = await this.load(id, actor);
    const received = await this.files.receive(req, { ownerModule: OWNER, uploadedById: actor.id });
    const file = received.file;
    try {
      await this.prisma.documentationText.update({
        where: { id },
        data: {
          storedFileId: file.id,
          fileName: file.name,
          fileExtension: file.extension,
          fileSize: BigInt(file.size),
          scanStatus: file.scanStatus,
        },
      });
    } catch (e) {
      await this.files.remove(file.id);
      throw e;
    }
    if (t.storedFileId) await this.files.remove(t.storedFileId);
    await this.record('file_added', actor, meta, id, { name: file.name });
    return this.detail(id, actor);
  }

  async download(id: string, res: Response, actor: Actor, meta: Meta) {
    const t = await this.load(id, actor);
    // Un fichier non analysé ou infecté n'est servi à personne (EF-34).
    if (!t.storedFileId || t.scanStatus !== 'clean')
      throw new NotFoundException('Fichier introuvable.');
    await this.files.send(res, t.storedFileId, t.fileName ?? undefined);
    await this.prisma.documentationText.update({
      where: { id },
      data: { downloads: { increment: 1 } },
    });
    await this.record('file_downloaded', actor, meta, id, { name: t.fileName });
  }

  async onScanned(stored: StoredFileView) {
    const t = await this.prisma.documentationText.findUnique({
      where: { storedFileId: stored.id },
    });
    if (!t) return;
    await this.prisma.documentationText.update({
      where: { id: t.id },
      data: { scanStatus: stored.scanStatus },
    });
    if (stored.scanStatus === 'infected') {
      // Un texte publié dont le fichier devient infecté repasse en brouillon : il n'est servi à personne.
      if (t.status !== 'draft') {
        await this.prisma.documentationText.update({
          where: { id: t.id },
          data: { status: 'draft', publishedAt: null },
        });
      }
      await this.notifications.notifyUsers('documentation.quarantined', [stored.uploadedById], {
        content: `Votre fichier « ${t.fileName ?? ''} » a été mis en quarantaine : l’analyse antivirus a détecté une menace. Il n’est pas joint au texte.`,
        link: `/documentation/${t.id}`,
      });
    }
  }

  async onPurged(storedIds: string[]) {
    await this.prisma.documentationText.updateMany({
      where: { storedFileId: { in: storedIds } },
      data: {
        storedFileId: null,
        fileName: null,
        fileExtension: null,
        fileSize: null,
        scanStatus: null,
      },
    });
  }
}
