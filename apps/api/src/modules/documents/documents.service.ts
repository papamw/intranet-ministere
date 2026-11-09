import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  type OnModuleInit,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { AuditService } from '../../core/audit/audit.service.js';
import { parseBody } from '../../core/auth/schemas.js';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { extensionsOf, KNOWN_TYPES, type FileFamily } from '../../core/files/file-types.js';
import { FilesService, type StoredFileView } from '../../core/files/files.service.js';
import { HomeBlockRegistry } from '../../core/home/home-block.registry.js';
import { JobQueue } from '../../core/jobs/job-queue.service.js';
import { JobRunner } from '../../core/jobs/job-runner.service.js';
import { NotificationService } from '../../core/notifications/notification.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import {
  canChangeAccess,
  canContribute,
  canRead,
  isManager,
  levelsFor,
  visibleAnywhereWhere,
  visibleWhere,
  type AccessLevel,
  type FileRef,
  type Viewer,
} from './access.js';
import {
  uploadFieldsSchema,
  type createFolderSchema,
  type listSchema,
  type mineSchema,
  type updateFileSchema,
  type updateFolderSchema,
} from './schemas.js';
import { SpacesService, type LoadedSpace } from './spaces.service.js';

export interface Meta {
  ip?: string;
  name: string;
}

export const OWNER = 'documents';
export const PURGE_TRASH_JOB = 'documents.purge-trash';
/** EF-35 : corbeille conservée 30 jours. */
export const TRASH_DAYS = 30;
const DAY = 24 * 60 * 60_000;

const fileInclude = {
  grants: { select: { userId: true, departmentId: true } },
  versions: { orderBy: { version: 'desc' as const } },
} satisfies Prisma.DocumentsFileInclude;
type LoadedFile = Prisma.DocumentsFileGetPayload<{ include: typeof fileInclude }>;

const refOf = (f: Pick<LoadedFile, 'accessLevel' | 'ownerId' | 'currentVersionId' | 'grants'>) =>
  ({
    accessLevel: f.accessLevel,
    ownerId: f.ownerId,
    available: f.currentVersionId !== null,
    grantUserIds: f.grants.flatMap((g) => (g.userId ? [g.userId] : [])),
    grantDepartmentIds: f.grants.flatMap((g) => (g.departmentId ? [g.departmentId] : [])),
  }) satisfies FileRef;

const familyOf = (ext: string): FileFamily | null => KNOWN_TYPES[ext]?.family ?? null;

const SORT: Record<z.infer<typeof listSchema>['sort'], string> = {
  name: 'name',
  type: 'extension',
  size: 'sizeBytes',
  owner: 'ownerName',
  updatedAt: 'updatedAt',
  access: 'accessLevel',
};

/** Actions réservées aux agents connectés : la route exige déjà une session, ceci le garantit au typage. */
function agentId(v: Viewer): string {
  if (v.id === null) throw new UnauthorizedException('Connexion requise.');
  return v.id;
}

const isUniqueViolation = (e: unknown) =>
  typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002';

/** Clé de comparaison d'un nom : l'index unique ignore la casse. */
const sameName = (name: string) => ({ name: { equals: name, mode: 'insensitive' as const } });

/**
 * Partage de données (EF-31 à EF-37). Les règles d'accès sont dans `access.ts` ; le contenu des fichiers, leur
 * analyse et leur téléchargement sont dans le noyau (`FilesService`). Tout refus de lecture répond 404 : on ne
 * révèle pas l'existence d'un fichier à qui devine son adresse (ES-03).
 */
@Injectable()
export class DocumentsService implements OnModuleInit {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(SpacesService) private readonly spaces: SpacesService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(HomeBlockRegistry) private readonly home: HomeBlockRegistry,
    @Inject(JobQueue) private readonly jobs: JobQueue,
    @Inject(JobRunner) private readonly runner: JobRunner,
  ) {}

  onModuleInit() {
    this.files.registerOwner(OWNER, {
      scanned: (f) => this.onScanned(f),
      purged: (ids) => this.onPurged(ids),
    });
    this.jobs.register(PURGE_TRASH_JOB, async () => void (await this.purgeTrash()));
    this.runner.every(PURGE_TRASH_JOB, 6 * 60 * 60_000);
    this.home.register(OWNER, 'recent-documents', async (ctx) => {
      const user = ctx.userId
        ? await this.prisma.user.findUnique({
            where: { id: ctx.userId },
            select: { departmentId: true },
          })
        : null;
      return this.recent(
        { id: ctx.userId, departmentId: user?.departmentId ?? null, permissions: ctx.permissions },
        5,
      );
    });
  }

  // ------------------------------------------------------------------ présentation

  private summary(f: LoadedFile | Omit<LoadedFile, 'versions'>, v: Viewer, extra: object = {}) {
    const current =
      'versions' in f ? f.versions.find((x) => x.id === f.currentVersionId) : undefined;
    return {
      id: f.id,
      name: f.name,
      extension: f.extension,
      family: familyOf(f.extension),
      size: Number(f.sizeBytes),
      owner: { id: f.ownerId, name: f.ownerName },
      updatedAt: f.updatedAt,
      accessLevel: f.accessLevel,
      available: f.currentVersionId !== null,
      /** État de l'analyse de la dernière version : visible du déposant et de l'administrateur. */
      status: f.ownerId === v.id || isManager(v) ? f.latestStatus : undefined,
      version: current?.version ?? null,
      spaceId: f.spaceId,
      folderId: f.folderId,
      ...extra,
    };
  }

  private async loadFile(id: string, includeDeleted = false): Promise<LoadedFile | null> {
    const f = await this.prisma.documentsFile.findUnique({ where: { id }, include: fileInclude });
    if (!f || (f.deletedAt && !includeDeleted)) return null;
    return f;
  }

  /** Fichier lisible par `v`, avec son espace ; 404 sinon (ES-03). */
  private async readable(v: Viewer, id: string, includeDeleted = false) {
    const f = await this.loadFile(id, includeDeleted);
    if (!f) throw new NotFoundException('Fichier introuvable.');
    const space = await this.spaces.load(v, f.spaceId).catch(() => null);
    if (!space || !canRead(v, space, refOf(f))) throw new NotFoundException('Fichier introuvable.');
    return { f, space };
  }

  private async liveFolder(spaceId: string, folderId: string | null | undefined) {
    if (!folderId) return null;
    const folder = await this.prisma.documentsFolder.findUnique({ where: { id: folderId } });
    if (!folder || folder.spaceId !== spaceId || folder.deletedAt) {
      throw new BadRequestException('Dossier introuvable dans cet espace.');
    }
    return folder;
  }

  private async breadcrumb(folderId: string | null) {
    const trail: { id: string; name: string }[] = [];
    let id = folderId;
    for (let i = 0; id && i < 50; i++) {
      const f = await this.prisma.documentsFolder.findUnique({ where: { id } });
      if (!f) break;
      trail.unshift({ id: f.id, name: f.name });
      id = f.parentId;
    }
    return trail;
  }

  private typeWhere(type: z.infer<typeof listSchema>['type']) {
    return type === 'all' ? {} : { extension: { in: extensionsOf(type) } };
  }

  private orderBy(sort: z.infer<typeof listSchema>['sort'], order?: 'asc' | 'desc') {
    const dir = order ?? (sort === 'updatedAt' || sort === 'size' ? 'desc' : 'asc');
    return [
      { [SORT[sort]]: dir },
      { id: 'asc' as const },
    ] as Prisma.DocumentsFileOrderByWithRelationInput[];
  }

  private async validateGrants(level: AccessLevel, users: string[], departments: string[]) {
    if (level !== 'restricted') return { users: [], departments: [] };
    const [u, d] = await Promise.all([
      this.prisma.user.count({ where: { id: { in: users } } }),
      this.prisma.department.count({ where: { id: { in: departments } } }),
    ]);
    if (u !== new Set(users).size)
      throw new BadRequestException('Agent inconnu dans la liste nommée.');
    if (d !== new Set(departments).size) {
      throw new BadRequestException('Direction inconnue dans la liste nommée.');
    }
    return { users: [...new Set(users)], departments: [...new Set(departments)] };
  }

  private assertLevel(space: LoadedSpace, level: AccessLevel) {
    if (!levelsFor(space).includes(level)) {
      throw new BadRequestException(
        'Le niveau « Direction » n’existe pas dans un espace sans direction.',
      );
    }
  }

  // ------------------------------------------------------------------ consultation

  async list(v: Viewer, spaceId: string, q: z.infer<typeof listSchema>) {
    const space = await this.spaces.load(v, spaceId);
    const folderId = q.folderId ?? null;
    await this.liveFolder(space.id, folderId);
    const where: Prisma.DocumentsFileWhereInput = {
      spaceId,
      folderId,
      deletedAt: null,
      ...this.typeWhere(q.type),
      ...visibleWhere(v, space),
    };
    const [total, rows, folders, trail] = await Promise.all([
      this.prisma.documentsFile.count({ where }),
      this.prisma.documentsFile.findMany({
        where,
        include: fileInclude,
        orderBy: this.orderBy(q.sort, q.order),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.documentsFolder.findMany({
        where: { spaceId, parentId: folderId, deletedAt: null },
        orderBy: { name: 'asc' },
      }),
      this.breadcrumb(folderId),
    ]);
    return {
      space: {
        id: space.id,
        name: space.name,
        common: space.departmentId === null,
        canContribute: canContribute(v, space),
        accessLevels: levelsFor(space),
      },
      breadcrumb: trail,
      folders: folders.map((f) => ({ id: f.id, name: f.name, updatedAt: f.updatedAt })),
      items: rows.map((f) => this.summary(f, v)),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  /** « Parcourir mes fichiers » (EF-37) : tout ce que j'ai déposé, avec l'état de l'analyse. */
  async mine(v: Viewer, q: z.infer<typeof mineSchema>) {
    const where: Prisma.DocumentsFileWhereInput = {
      ownerId: agentId(v),
      deletedAt: null,
      ...this.typeWhere(q.type),
    };
    const [total, rows] = await Promise.all([
      this.prisma.documentsFile.count({ where }),
      this.prisma.documentsFile.findMany({
        where,
        include: { ...fileInclude, space: { select: { id: true, name: true } } },
        orderBy: this.orderBy(q.sort, q.order),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return {
      items: rows.map((f) => this.summary(f, v, { space: f.space })),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  /** Bloc d'accueil « Documents récents » (EF-12) : les derniers documents accessibles à l'agent. */
  async recent(v: Viewer, limit: number) {
    const own = v.departmentId
      ? await this.prisma.documentsSpace.findMany({
          where: { departmentId: v.departmentId },
          select: { id: true },
        })
      : [];
    const rows = await this.prisma.documentsFile.findMany({
      where: {
        deletedAt: null,
        currentVersionId: { not: null },
        space: { active: true },
        ...visibleAnywhereWhere(
          v,
          own.map((s) => s.id),
        ),
      },
      include: { ...fileInclude, space: { select: { id: true, name: true } } },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: limit,
    });
    return { items: rows.map((f) => this.summary(f, v, { space: f.space })) };
  }

  async detail(v: Viewer, id: string) {
    const { f, space } = await this.readable(v, id);
    const contribute = canContribute(v, space);
    const changeAccess = canChangeAccess(v, f);
    const seesAll = f.ownerId === v.id || isManager(v);
    const grants = changeAccess ? await this.describeGrants(f) : undefined;
    return {
      ...this.summary(f, v),
      space: { id: space.id, name: space.name, common: space.departmentId === null },
      breadcrumb: await this.breadcrumb(f.folderId),
      versions: f.versions
        .filter((x) => seesAll || x.scanStatus === 'clean')
        .map((x) => ({
          id: x.id,
          version: x.version,
          size: Number(x.sizeBytes),
          uploadedBy: { id: x.uploadedById, name: x.uploadedByName },
          createdAt: x.createdAt,
          status: x.scanStatus,
          current: x.id === f.currentVersionId,
        })),
      restricted: grants,
      accessLevels: levelsFor(space),
      abilities: {
        download: f.currentVersionId !== null,
        rename: contribute,
        move: contribute,
        delete: contribute || f.ownerId === v.id,
        replace: contribute,
        changeAccess,
      },
    };
  }

  private async describeGrants(f: LoadedFile) {
    const ref = refOf(f);
    const [users, departments] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: ref.grantUserIds } },
        select: { id: true, firstName: true, lastName: true },
      }),
      this.prisma.department.findMany({
        where: { id: { in: ref.grantDepartmentIds } },
        select: { id: true, name: true },
      }),
    ]);
    return {
      users: users.map((u) => ({ id: u.id, name: `${u.firstName} ${u.lastName}` })),
      departments,
    };
  }

  /** Téléchargement de la version courante, ou d'une version donnée de l'historique (EF-36). */
  async download(v: Viewer, id: string, res: Response, meta: Meta, versionId?: string) {
    const { f } = await this.readable(v, id);
    const version = versionId
      ? f.versions.find((x) => x.id === versionId)
      : f.versions.find((x) => x.id === f.currentVersionId);
    if (!version || version.scanStatus !== 'clean')
      throw new NotFoundException('Fichier introuvable.');
    await this.audit.record({
      action: 'documents.downloaded',
      userId: v.id,
      objectType: 'documents_file',
      objectId: f.id,
      ipAddress: meta.ip,
      details: { name: f.name, version: version.version },
    });
    await this.files.send(res, version.storedFileId, f.name);
  }

  // ------------------------------------------------------------------ dépôt

  /** Un fichier du même nom existe-t-il ? L'interface pose la question avant d'envoyer (EF-36). */
  async nameCheck(v: Viewer, spaceId: string, name: string, folderId?: string) {
    const space = await this.spaces.load(v, spaceId);
    if (!canContribute(v, space))
      throw new ForbiddenException('Vous ne pouvez pas déposer dans cet espace.');
    const existing = await this.prisma.documentsFile.findFirst({
      where: { spaceId, folderId: folderId ?? null, deletedAt: null, ...sameName(name) },
      include: fileInclude,
    });
    if (!existing) return { exists: false };
    const visible = canRead(v, space, refOf(existing));
    return { exists: true, fileId: visible ? existing.id : undefined, canReplace: visible };
  }

  /**
   * Dépôt (EF-32) : le droit est vérifié avant de recevoir le fichier ; les champs, après. Un nom déjà pris dans
   * le dossier devient une nouvelle version, sur confirmation (EF-36). Le fichier n'est visible des autres qu'après
   * l'analyse antivirus (EF-34).
   */
  async upload(v: Viewer, spaceId: string, req: Request, meta: Meta) {
    const space = await this.spaces.load(v, spaceId);
    if (!space.active) throw new NotFoundException('Espace introuvable.');
    if (!canContribute(v, space))
      throw new ForbiddenException('Vous ne pouvez pas déposer dans cet espace.');

    const received = await this.files.receive(req, {
      ownerModule: OWNER,
      uploadedById: agentId(v),
    });
    try {
      const fields = parseBody(uploadFieldsSchema, received.fields);
      const folder = await this.liveFolder(space.id, fields.folderId);
      const existing = await this.prisma.documentsFile.findFirst({
        where: {
          spaceId,
          folderId: folder?.id ?? null,
          deletedAt: null,
          ...sameName(received.file.name),
        },
        include: fileInclude,
      });
      if (existing)
        return await this.addVersion(v, space, existing, received.file, fields.replace, meta);

      if (!fields.accessLevel) throw new BadRequestException('Niveau d’accès obligatoire.');
      this.assertLevel(space, fields.accessLevel);
      const grants = await this.validateGrants(
        fields.accessLevel,
        fields.restrictedUsers,
        fields.restrictedDepartments,
      );
      const created = await this.prisma.$transaction(async (tx) => {
        const doc = await tx.documentsFile.create({
          data: {
            spaceId,
            folderId: folder?.id ?? null,
            name: received.file.name,
            extension: received.file.extension,
            accessLevel: fields.accessLevel!,
            ownerId: agentId(v),
            ownerName: meta.name,
            sizeBytes: BigInt(received.file.size),
            grants: {
              create: [
                ...grants.users.map((userId) => ({ userId })),
                ...grants.departments.map((departmentId) => ({ departmentId })),
              ],
            },
          },
        });
        await tx.documentsFileVersion.create({
          data: {
            fileId: doc.id,
            version: 1,
            storedFileId: received.file.id,
            uploadedById: agentId(v),
            uploadedByName: meta.name,
            sizeBytes: BigInt(received.file.size),
          },
        });
        return tx.documentsFile.findUniqueOrThrow({ where: { id: doc.id }, include: fileInclude });
      });
      await this.audit.record({
        action: 'documents.uploaded',
        userId: v.id,
        objectType: 'documents_file',
        objectId: created.id,
        ipAddress: meta.ip,
        details: {
          name: created.name,
          space: space.name,
          accessLevel: created.accessLevel,
          size: received.file.size,
          sha256: received.file.sha256,
        },
      });
      return this.summary(created, v, { version: 1 });
    } catch (e) {
      await this.files.remove(received.file.id);
      if (isUniqueViolation(e)) {
        throw new ConflictException('Un fichier du même nom vient d’être déposé : réessayez.');
      }
      throw e;
    }
  }

  private async addVersion(
    v: Viewer,
    space: LoadedSpace,
    existing: LoadedFile,
    stored: StoredFileView,
    confirmed: boolean,
    meta: Meta,
  ) {
    const visible = canRead(v, space, refOf(existing));
    if (!confirmed || !visible) {
      throw new ConflictException({
        statusCode: 409,
        message: visible
          ? 'Un fichier du même nom existe déjà : confirmez le remplacement pour en créer une nouvelle version.'
          : 'Un fichier du même nom existe déjà dans ce dossier.',
        existingId: visible ? existing.id : undefined,
      });
    }
    const next = (existing.versions[0]?.version ?? 0) + 1;
    await this.prisma.$transaction([
      this.prisma.documentsFileVersion.create({
        data: {
          fileId: existing.id,
          version: next,
          storedFileId: stored.id,
          uploadedById: agentId(v),
          uploadedByName: meta.name,
          sizeBytes: BigInt(stored.size),
        },
      }),
      this.prisma.documentsFile.update({
        where: { id: existing.id },
        data: { latestStatus: 'pending' },
      }),
    ]);
    await this.audit.record({
      action: 'documents.version_uploaded',
      userId: v.id,
      objectType: 'documents_file',
      objectId: existing.id,
      ipAddress: meta.ip,
      details: { name: existing.name, version: next, size: stored.size, sha256: stored.sha256 },
    });
    const updated = (await this.loadFile(existing.id))!;
    return this.summary(updated, v, { version: next, replaced: true });
  }

  /** Fin de l'analyse d'une version (rappel du noyau). */
  async onScanned(stored: StoredFileView) {
    const version = await this.prisma.documentsFileVersion.findUnique({
      where: { storedFileId: stored.id },
      include: { file: { include: fileInclude } },
    });
    if (!version) return;
    await this.prisma.documentsFileVersion.update({
      where: { id: version.id },
      data: { scanStatus: stored.scanStatus },
    });
    const doc = version.file;
    const latest = doc.versions[0]?.id === version.id;
    if (stored.scanStatus === 'clean') {
      const current = doc.versions.find((x) => x.id === doc.currentVersionId);
      if (!current || version.version > current.version) {
        await this.prisma.documentsFile.update({
          where: { id: doc.id },
          data: {
            currentVersionId: version.id,
            sizeBytes: version.sizeBytes,
            ...(latest ? { latestStatus: 'clean' } : {}),
          },
        });
      } else if (latest) {
        await this.prisma.documentsFile.update({
          where: { id: doc.id },
          data: { latestStatus: 'clean' },
        });
      }
      if (version.version === 1 && !doc.deletedAt) await this.notifyUploaded(doc);
    } else {
      if (latest) {
        await this.prisma.documentsFile.update({
          where: { id: doc.id },
          data: { latestStatus: stored.scanStatus },
        });
      }
      if (stored.scanStatus === 'infected') {
        await this.notifications.notifyUsers('documents.quarantined', [version.uploadedById], {
          content: `Votre fichier « ${doc.name} » a été mis en quarantaine : l’analyse antivirus a détecté une menace. Il n’est pas disponible.`,
          link: '/documents/mes-fichiers',
        });
      }
    }
  }

  /**
   * « Document déposé dans mon espace » (EF-05) : les agents de la direction propriétaire qui peuvent lire le
   * fichier, sauf le déposant. Rien pour l'espace commun (trop de destinataires).
   */
  private async notifyUploaded(doc: LoadedFile) {
    const space = await this.prisma.documentsSpace.findUnique({ where: { id: doc.spaceId } });
    if (!space?.departmentId || !space.active) return;
    const members = await this.prisma.user.findMany({
      where: { departmentId: space.departmentId, active: true },
      select: { id: true },
    });
    const ref = { ...refOf(doc), available: true };
    const recipients = members
      .map((m) => m.id)
      .filter((id) =>
        canRead({ id, departmentId: space.departmentId, permissions: [] }, space, ref),
      );
    if (!recipients.length) return;
    await this.notifications.broadcast(
      'documents.uploaded',
      { kind: 'users', userIds: recipients },
      {
        content: `Nouveau document dans l’espace « ${space.name} » : ${doc.name}`,
        link: `/documents/fichiers/${doc.id}`,
        exceptUserId: doc.ownerId,
      },
    );
  }

  /** Le noyau a purgé des fichiers en quarantaine : on retire les versions, et le document s'il n'en a plus. */
  async onPurged(storedIds: string[]) {
    const versions = await this.prisma.documentsFileVersion.findMany({
      where: { storedFileId: { in: storedIds } },
      select: { id: true, fileId: true },
    });
    if (!versions.length) return;
    await this.prisma.documentsFileVersion.deleteMany({
      where: { id: { in: versions.map((x) => x.id) } },
    });
    for (const fileId of new Set(versions.map((x) => x.fileId))) {
      if ((await this.prisma.documentsFileVersion.count({ where: { fileId } })) === 0) {
        await this.prisma.documentsFile.delete({ where: { id: fileId } });
      }
    }
  }

  // ------------------------------------------------------------------ organisation

  async update(v: Viewer, id: string, body: z.infer<typeof updateFileSchema>, meta: Meta) {
    const { f, space } = await this.readable(v, id);
    const moving = body.name !== undefined || body.folderId !== undefined;
    if (moving && !canContribute(v, space)) {
      throw new ForbiddenException('Vous ne pouvez pas organiser les fichiers de cet espace.');
    }
    const accessChange = body.accessLevel !== undefined || body.restricted !== undefined;
    if (accessChange && !canChangeAccess(v, f)) {
      throw new ForbiddenException(
        'Seuls le déposant et l’administrateur changent le niveau d’accès.',
      );
    }

    const folderId = body.folderId === undefined ? f.folderId : body.folderId;
    if (body.folderId !== undefined) await this.liveFolder(space.id, body.folderId);
    const name = body.name ?? f.name;
    if (body.name !== undefined && body.name.split('.').pop()?.toLowerCase() !== f.extension) {
      throw new BadRequestException(`Le nom doit garder l’extension « .${f.extension} ».`);
    }

    const level = body.accessLevel ?? f.accessLevel;
    this.assertLevel(space, level);
    const before = refOf(f);
    const grants = accessChange
      ? await this.validateGrants(
          level,
          body.restricted?.users ?? (body.accessLevel ? [] : before.grantUserIds),
          body.restricted?.departments ?? (body.accessLevel ? [] : before.grantDepartmentIds),
        )
      : undefined;

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.documentsFile.update({
          where: { id },
          data: { name, folderId, accessLevel: level },
        });
        if (grants) {
          await tx.documentsFileAccess.deleteMany({ where: { fileId: id } });
          await tx.documentsFileAccess.createMany({
            data: [
              ...grants.users.map((userId) => ({ fileId: id, userId })),
              ...grants.departments.map((departmentId) => ({ fileId: id, departmentId })),
            ],
          });
        }
      });
    } catch (e) {
      if (isUniqueViolation(e))
        throw new ConflictException('Un fichier du même nom existe déjà à cet endroit.');
      throw e;
    }
    if (moving) {
      await this.audit.record({
        action: 'documents.updated',
        userId: v.id,
        objectType: 'documents_file',
        objectId: id,
        ipAddress: meta.ip,
        details: { before: { name: f.name, folderId: f.folderId }, after: { name, folderId } },
      });
    }
    if (accessChange) {
      await this.audit.record({
        action: 'documents.access_changed',
        userId: v.id,
        objectType: 'documents_file',
        objectId: id,
        ipAddress: meta.ip,
        details: {
          name,
          before: {
            level: f.accessLevel,
            users: before.grantUserIds,
            departments: before.grantDepartmentIds,
          },
          after: { level, users: grants?.users ?? [], departments: grants?.departments ?? [] },
        },
      });
    }
    return this.detail(v, id);
  }

  /** Mise à la corbeille (EF-35) : restaurable 30 jours. */
  async remove(v: Viewer, id: string, meta: Meta) {
    const { f, space } = await this.readable(v, id);
    if (!canContribute(v, space) && f.ownerId !== v.id) {
      throw new ForbiddenException('Vous ne pouvez pas supprimer ce fichier.');
    }
    await this.prisma.documentsFile.update({
      where: { id },
      data: { deletedAt: new Date(), deletedById: v.id, trashedWithId: null },
    });
    await this.audit.record({
      action: 'documents.deleted',
      userId: v.id,
      objectType: 'documents_file',
      objectId: id,
      ipAddress: meta.ip,
      details: { name: f.name, space: space.name },
    });
  }

  async createFolder(
    v: Viewer,
    spaceId: string,
    body: z.infer<typeof createFolderSchema>,
    meta: Meta,
  ) {
    const space = await this.spaces.load(v, spaceId);
    if (!canContribute(v, space))
      throw new ForbiddenException('Vous ne pouvez pas organiser cet espace.');
    await this.liveFolder(space.id, body.parentId);
    try {
      const folder = await this.prisma.documentsFolder.create({
        data: {
          spaceId,
          parentId: body.parentId ?? null,
          name: body.name,
          createdById: agentId(v),
        },
      });
      await this.audit.record({
        action: 'documents.folder_created',
        userId: v.id,
        objectType: 'documents_folder',
        objectId: folder.id,
        ipAddress: meta.ip,
        details: { name: folder.name, space: space.name },
      });
      return { id: folder.id, name: folder.name, parentId: folder.parentId };
    } catch (e) {
      if (isUniqueViolation(e))
        throw new ConflictException('Un dossier du même nom existe déjà ici.');
      throw e;
    }
  }

  private async contributableFolder(v: Viewer, id: string, includeDeleted = false) {
    const folder = await this.prisma.documentsFolder.findUnique({ where: { id } });
    if (!folder || (folder.deletedAt && !includeDeleted))
      throw new NotFoundException('Dossier introuvable.');
    const space = await this.spaces.load(v, folder.spaceId);
    if (!canContribute(v, space))
      throw new ForbiddenException('Vous ne pouvez pas organiser cet espace.');
    return { folder, space };
  }

  async updateFolder(v: Viewer, id: string, body: z.infer<typeof updateFolderSchema>, meta: Meta) {
    const { folder, space } = await this.contributableFolder(v, id);
    const parentId = body.parentId === undefined ? folder.parentId : body.parentId;
    if (body.parentId !== undefined && body.parentId !== null) {
      await this.liveFolder(space.id, body.parentId);
      // Pas de cycle : le nouveau parent ne doit pas être le dossier lui-même ni l'un de ses descendants.
      let cursor: string | null = body.parentId;
      for (let i = 0; cursor && i < 100; i++) {
        if (cursor === id)
          throw new BadRequestException('Un dossier ne peut pas être déplacé dans lui-même.');
        cursor =
          (await this.prisma.documentsFolder.findUnique({ where: { id: cursor } }))?.parentId ??
          null;
      }
    }
    try {
      const updated = await this.prisma.documentsFolder.update({
        where: { id },
        data: { name: body.name ?? folder.name, parentId },
      });
      await this.audit.record({
        action: 'documents.folder_updated',
        userId: v.id,
        objectType: 'documents_folder',
        objectId: id,
        ipAddress: meta.ip,
        details: {
          before: { name: folder.name, parentId: folder.parentId },
          after: { name: updated.name, parentId },
        },
      });
      return { id: updated.id, name: updated.name, parentId: updated.parentId };
    } catch (e) {
      if (isUniqueViolation(e))
        throw new ConflictException('Un dossier du même nom existe déjà ici.');
      throw e;
    }
  }

  private async descendants(rootId: string): Promise<string[]> {
    const all: string[] = [];
    let frontier = [rootId];
    while (frontier.length) {
      const children = await this.prisma.documentsFolder.findMany({
        where: { parentId: { in: frontier }, deletedAt: null },
        select: { id: true },
      });
      frontier = children.map((c) => c.id);
      all.push(...frontier);
    }
    return all;
  }

  /** Corbeille d'un dossier : son contenu part avec lui et reviendra avec lui. */
  async removeFolder(v: Viewer, id: string, meta: Meta) {
    const { folder, space } = await this.contributableFolder(v, id);
    const now = new Date();
    const inner = await this.descendants(id);
    const folderIds = [id, ...inner];
    await this.prisma.$transaction([
      this.prisma.documentsFolder.update({
        where: { id },
        data: { deletedAt: now, deletedById: v.id, trashedWithId: null },
      }),
      this.prisma.documentsFolder.updateMany({
        where: { id: { in: inner }, deletedAt: null },
        data: { deletedAt: now, deletedById: v.id, trashedWithId: id },
      }),
      this.prisma.documentsFile.updateMany({
        where: { folderId: { in: folderIds }, deletedAt: null },
        data: { deletedAt: now, deletedById: v.id, trashedWithId: id },
      }),
    ]);
    await this.audit.record({
      action: 'documents.folder_deleted',
      userId: v.id,
      objectType: 'documents_folder',
      objectId: id,
      ipAddress: meta.ip,
      details: { name: folder.name, space: space.name, folders: inner.length },
    });
  }

  // ------------------------------------------------------------------ corbeille

  async trash(v: Viewer) {
    const spaces = await this.spaces.contributable(v);
    const spaceIds = spaces.map((s) => s.id);
    const names = new Map(spaces.map((s) => [s.id, s.name]));
    const [files, folders] = await Promise.all([
      this.prisma.documentsFile.findMany({
        where: {
          deletedAt: { not: null },
          trashedWithId: null,
          ...(isManager(v) ? {} : { OR: [{ spaceId: { in: spaceIds } }, { ownerId: agentId(v) }] }),
        },
        include: { ...fileInclude, space: { select: { id: true, name: true } } },
        orderBy: { deletedAt: 'desc' },
        take: 200,
      }),
      this.prisma.documentsFolder.findMany({
        where: {
          deletedAt: { not: null },
          trashedWithId: null,
          ...(isManager(v) ? {} : { spaceId: { in: spaceIds } }),
        },
        orderBy: { deletedAt: 'desc' },
        take: 200,
      }),
    ]);
    const purgeAt = (d: Date | null) => (d ? new Date(d.getTime() + TRASH_DAYS * DAY) : null);
    return {
      retentionDays: TRASH_DAYS,
      files: files.map((f) => ({
        ...this.summary(f, v, { space: f.space }),
        deletedAt: f.deletedAt,
        purgeAt: purgeAt(f.deletedAt),
      })),
      folders: folders.map((f) => ({
        id: f.id,
        name: f.name,
        space: { id: f.spaceId, name: names.get(f.spaceId) ?? '' },
        deletedAt: f.deletedAt,
        purgeAt: purgeAt(f.deletedAt),
      })),
    };
  }

  async restoreFile(v: Viewer, id: string, meta: Meta) {
    const f = await this.loadFile(id, true);
    if (!f || !f.deletedAt || f.trashedWithId)
      throw new NotFoundException('Fichier introuvable dans la corbeille.');
    const space = await this.spaces.load(v, f.spaceId);
    if (!canContribute(v, space) && f.ownerId !== v.id)
      throw new NotFoundException('Fichier introuvable.');
    const folder = f.folderId
      ? await this.prisma.documentsFolder.findUnique({ where: { id: f.folderId } })
      : null;
    const folderId = folder && !folder.deletedAt ? folder.id : null; // dossier disparu : retour à la racine
    try {
      await this.prisma.documentsFile.update({
        where: { id },
        data: { deletedAt: null, deletedById: null, folderId },
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException(
          'Un fichier du même nom existe déjà à cet endroit : renommez-le d’abord.',
        );
      }
      throw e;
    }
    await this.audit.record({
      action: 'documents.restored',
      userId: v.id,
      objectType: 'documents_file',
      objectId: id,
      ipAddress: meta.ip,
      details: { name: f.name },
    });
    return this.summary((await this.loadFile(id))!, v);
  }

  async restoreFolder(v: Viewer, id: string, meta: Meta) {
    const { folder } = await this.contributableFolder(v, id, true);
    if (!folder.deletedAt || folder.trashedWithId)
      throw new NotFoundException('Dossier introuvable dans la corbeille.');
    const parent = folder.parentId
      ? await this.prisma.documentsFolder.findUnique({ where: { id: folder.parentId } })
      : null;
    const parentId = parent && !parent.deletedAt ? parent.id : null;
    try {
      await this.prisma.$transaction([
        this.prisma.documentsFolder.update({
          where: { id },
          data: { deletedAt: null, deletedById: null, parentId },
        }),
        this.prisma.documentsFolder.updateMany({
          where: { trashedWithId: id },
          data: { deletedAt: null, deletedById: null, trashedWithId: null },
        }),
        this.prisma.documentsFile.updateMany({
          where: { trashedWithId: id },
          data: { deletedAt: null, deletedById: null, trashedWithId: null },
        }),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException(
          'Un dossier du même nom existe déjà à cet endroit : renommez-le d’abord.',
        );
      }
      throw e;
    }
    await this.audit.record({
      action: 'documents.folder_restored',
      userId: v.id,
      objectType: 'documents_folder',
      objectId: id,
      ipAddress: meta.ip,
      details: { name: folder.name },
    });
    return { id, name: folder.name, parentId };
  }

  /** Purge définitive de la corbeille après 30 jours (EF-35) : versions, fichiers stockés, dossiers. */
  async purgeTrash(now = new Date()): Promise<{ files: number; folders: number }> {
    const before = new Date(now.getTime() - TRASH_DAYS * DAY);
    const files = await this.prisma.documentsFile.findMany({
      where: { deletedAt: { lt: before } },
      include: { versions: { select: { storedFileId: true } } },
      take: 500,
    });
    for (const f of files) {
      for (const x of f.versions) await this.files.remove(x.storedFileId);
      await this.prisma.documentsFile.delete({ where: { id: f.id } });
      await this.audit.record({
        action: 'documents.purged',
        objectType: 'documents_file',
        objectId: f.id,
        details: { name: f.name, versions: f.versions.length },
      });
    }
    // Dossiers : des feuilles vers la racine (un dossier parent ne part qu'une fois vide).
    let folders = 0;
    for (let round = 0; round < 100; round++) {
      const leaves = await this.prisma.documentsFolder.findMany({
        where: { deletedAt: { lt: before }, children: { none: {} }, files: { none: {} } },
        select: { id: true },
        take: 500,
      });
      if (!leaves.length) break;
      await this.prisma.documentsFolder.deleteMany({
        where: { id: { in: leaves.map((l) => l.id) } },
      });
      folders += leaves.length;
    }
    return { files: files.length, folders };
  }

  // ------------------------------------------------------------------ liste nommée

  /** Agents et directions proposés pour la liste nommée du niveau « Restreint ». */
  async recipients(q: string) {
    const term = q.trim();
    const [users, departments] = await Promise.all([
      term.length < 2
        ? []
        : this.prisma.user.findMany({
            where: {
              active: true,
              OR: [
                { lastName: { contains: term, mode: 'insensitive' } },
                { firstName: { contains: term, mode: 'insensitive' } },
                { employeeNumber: { contains: term, mode: 'insensitive' } },
              ],
            },
            select: {
              id: true,
              firstName: true,
              lastName: true,
              department: { select: { name: true } },
            },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
            take: 20,
          }),
      this.prisma.department.findMany({
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    return {
      users: users.map((u) => ({
        id: u.id,
        name: `${u.firstName} ${u.lastName}`,
        department: u.department?.name ?? null,
      })),
      departments,
    };
  }
}
