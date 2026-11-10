import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { FilesService, type StoredFileView } from '../../core/files/files.service.js';
import { NotificationService } from '../../core/notifications/notification.service.js';
import type { NewsAttachment } from '../../generated/prisma/client.js';

const OWNER = 'news';
export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg'];
export const MAX_ATTACHMENTS = 10;

export type AttachmentRole = 'image' | 'attachment';

/**
 * Image à la une et pièces jointes des publications (EF-21, EF-22). Les droits (qui modifie, qui lit) sont décidés
 * par `NewsService` : ce service range, présente et sert les fichiers. Un fichier n'est montré ou servi aux lecteurs
 * qu'une fois analysé (EF-34).
 */
@Injectable()
export class AttachmentsService implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
  ) {}

  onModuleInit() {
    this.files.registerOwner(OWNER, {
      scanned: (f) => this.onScanned(f),
      purged: (ids) => this.onPurged(ids),
    });
  }

  private view(a: NewsAttachment, full: boolean) {
    return {
      id: a.id,
      role: a.role as AttachmentRole,
      name: a.name,
      extension: a.extension,
      size: Number(a.sizeBytes),
      // L'état d'analyse n'est montré qu'à ceux qui préparent la publication.
      ...(full ? { scanStatus: a.scanStatus } : {}),
    };
  }

  /** Image et pièces jointes d'une publication. `full` : l'auteur et les éditeurs voient aussi les fichiers non analysés. */
  async forPost(postId: string, full: boolean) {
    const rows = await this.prisma.newsAttachment.findMany({
      where: { postId, ...(full ? {} : { scanStatus: 'clean' }) },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    const image = rows.find((r) => r.role === 'image');
    return {
      image: image ? this.view(image, full) : null,
      attachments: rows.filter((r) => r.role === 'attachment').map((r) => this.view(r, full)),
    };
  }

  /** Identifiants des publications ayant une image servie, pour les listes. */
  async imageFlags(postIds: string[]): Promise<Map<string, string>> {
    if (!postIds.length) return new Map();
    const rows = await this.prisma.newsAttachment.findMany({
      where: { postId: { in: postIds }, role: 'image', scanStatus: 'clean' },
      select: { id: true, postId: true },
    });
    return new Map(rows.map((r) => [r.postId, r.id]));
  }

  /** Reçoit un fichier. Le droit de modifier la publication a déjà été vérifié par l'appelant. */
  async add(postId: string, role: AttachmentRole, req: Request, uploadedById: string) {
    if (role === 'attachment') {
      const count = await this.prisma.newsAttachment.count({
        where: { postId, role: 'attachment' },
      });
      if (count >= MAX_ATTACHMENTS)
        throw new BadRequestException(
          `Une publication accepte au plus ${MAX_ATTACHMENTS} pièces jointes.`,
        );
    }
    const received = await this.files.receive(req, { ownerModule: OWNER, uploadedById });
    const file = received.file;
    try {
      if (role === 'image' && !IMAGE_EXTENSIONS.includes(file.extension)) {
        throw new BadRequestException('L’image doit être au format PNG ou JPEG.');
      }
      if (role === 'image') await this.removeImageOf(postId);
      const created = await this.prisma.newsAttachment.create({
        data: {
          postId,
          storedFileId: file.id,
          role,
          name: file.name,
          extension: file.extension,
          sizeBytes: BigInt(file.size),
          scanStatus: file.scanStatus,
          sortOrder: role === 'attachment' ? await this.nextOrder(postId) : 0,
        },
      });
      return this.view(created, true);
    } catch (e) {
      await this.files.remove(file.id);
      throw e;
    }
  }

  private async nextOrder(postId: string) {
    const last = await this.prisma.newsAttachment.aggregate({
      where: { postId },
      _max: { sortOrder: true },
    });
    return (last._max.sortOrder ?? 0) + 1;
  }

  private async removeImageOf(postId: string) {
    const old = await this.prisma.newsAttachment.findFirst({ where: { postId, role: 'image' } });
    if (old) await this.drop(old);
  }

  private async drop(a: NewsAttachment) {
    await this.prisma.newsAttachment.delete({ where: { id: a.id } });
    await this.files.remove(a.storedFileId);
  }

  async remove(postId: string, attachmentId: string) {
    const a = await this.prisma.newsAttachment.findFirst({ where: { id: attachmentId, postId } });
    if (!a) throw new NotFoundException('Fichier introuvable.');
    await this.drop(a);
    return a;
  }

  /** Supprime les fichiers d'une publication avant sa suppression. */
  async removeAllOf(postId: string) {
    const rows = await this.prisma.newsAttachment.findMany({ where: { postId } });
    for (const a of rows) await this.files.remove(a.storedFileId);
  }

  /** Sert le fichier. `full` : l'appelant prépare la publication ; sinon seul un fichier sain est servi (404 sinon). */
  async send(postId: string, attachmentId: string, res: Response) {
    const a = await this.prisma.newsAttachment.findFirst({ where: { id: attachmentId, postId } });
    if (!a || a.scanStatus !== 'clean') throw new NotFoundException('Fichier introuvable.');
    await this.files.send(res, a.storedFileId, a.name);
    return a;
  }

  async onScanned(stored: StoredFileView) {
    const a = await this.prisma.newsAttachment.findUnique({ where: { storedFileId: stored.id } });
    if (!a) return;
    await this.prisma.newsAttachment.update({
      where: { id: a.id },
      data: { scanStatus: stored.scanStatus },
    });
    if (stored.scanStatus === 'infected') {
      await this.notifications.notifyUsers('news.quarantined', [stored.uploadedById], {
        content: `Votre fichier « ${a.name} » a été mis en quarantaine : l’analyse antivirus a détecté une menace. Il n’est pas joint à la publication.`,
        link: `/actualites/${a.postId}`,
      });
    }
  }

  async onPurged(storedIds: string[]) {
    await this.prisma.newsAttachment.deleteMany({ where: { storedFileId: { in: storedIds } } });
  }
}
