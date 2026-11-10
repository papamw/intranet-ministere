import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { Transform } from 'node:stream';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
  type OnModuleInit,
} from '@nestjs/common';
import busboy from 'busboy';
import type { Request, Response } from 'express';
import { fileTypeFromFile } from 'file-type';
import { AuditService } from '../audit/audit.service.js';
import { DEFAULT_SETTINGS } from '../database/core-data.js';
import { PRISMA } from '../database/database.module.js';
import type { PrismaClient } from '../database/prisma-client.js';
import { JobQueue, type JobRecord } from '../jobs/job-queue.service.js';
import { JobRunner } from '../jobs/job-runner.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { cleanName, extensionOf, KNOWN_TYPES, looksLikeText } from './file-types.js';
import { StorageService } from './storage.service.js';
import { VirusScanner } from './virus-scanner.js';

export type ScanState = 'pending' | 'clean' | 'infected' | 'error';

/** Ce que le noyau expose d'un fichier stocké. La clé de stockage ne sort jamais du noyau. */
export interface StoredFileView {
  id: string;
  name: string;
  extension: string;
  mimeType: string;
  size: number;
  sha256: string;
  scanStatus: ScanState;
  /** Signature détectée ou erreur d'analyse ; vide pour un fichier sain. */
  scanResult: string | null;
  ownerModule: string;
  uploadedById: string;
  createdAt: Date;
}

/** Ce qu'un module propriétaire apprend de ses fichiers. */
export interface FileOwnerHooks {
  /** Analyse terminée (sain ou infecté) : avertir le déposant, rendre le document visible… */
  scanned?: (file: StoredFileView) => Promise<void>;
  /** Fichiers supprimés définitivement par le noyau (purge de la quarantaine) : retirer les références. */
  purged?: (fileIds: string[]) => Promise<void>;
}

export interface ReceiveOptions {
  ownerModule: string;
  uploadedById: string;
  /** Extensions admises à la place de la liste blanche générale (ex. les logiciels du catalogue d'outils). */
  extensions?: string[];
  /** Taille maximale en Mo à la place du paramètre général. */
  maxMb?: number;
}

export interface Received {
  file: StoredFileView;
  /** Champs texte envoyés avec le fichier (espace, niveau d'accès…), à valider par le module. */
  fields: Record<string, string>;
}

export const SCAN_JOB = 'core.files.scan';
export const PURGE_JOB = 'core.files.purge-quarantine';
const SCAN_ATTEMPTS = 5;
const MAX_FIELDS = 20;
const MB = 1024 * 1024;

type Row = Awaited<ReturnType<PrismaClient['storedFile']['findUniqueOrThrow']>>;

const viewOf = (r: Row): StoredFileView => ({
  id: r.id,
  name: r.originalName,
  extension: r.extension,
  mimeType: r.mimeType,
  size: Number(r.sizeBytes),
  sha256: r.sha256,
  scanStatus: r.scanStatus,
  scanResult: r.scanResult,
  ownerModule: r.ownerModule,
  uploadedById: r.uploadedById,
  createdAt: r.createdAt,
});

/** En-tête `Content-Disposition` sûr : nom ASCII de repli et nom UTF-8 encodé (RFC 6266). */
export function contentDisposition(name: string): string {
  const ascii = name
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/[\\"]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * Fichiers déposés (AD-08, ES-05, EF-32, EF-34). Le noyau reçoit, vérifie, stocke, analyse et sert ; le module
 * propriétaire garde ses métadonnées et décide de l'accès avant d'appeler `send`. Un fichier n'est servi que
 * s'il est sain.
 */
@Injectable()
export class FilesService implements OnModuleInit {
  private readonly log = new Logger('Files');
  private readonly owners = new Map<string, FileOwnerHooks>();

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(StorageService) private readonly storage: StorageService,
    @Inject(VirusScanner) private readonly scanner: VirusScanner,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(JobQueue) private readonly jobs: JobQueue,
    @Inject(JobRunner) private readonly runner: JobRunner,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    this.jobs.register(SCAN_JOB, (p: { fileId: string }, job) => this.scan(p.fileId, job));
    this.jobs.register(PURGE_JOB, () => this.purgeQuarantine().then(() => undefined));
    this.runner.every(PURGE_JOB, 6 * 60 * 60_000);
  }

  /** Un module déclare ses fichiers : il sera prévenu de leur analyse et de leur purge. */
  registerOwner(ownerModule: string, hooks: FileOwnerHooks): void {
    if (this.owners.has(ownerModule))
      throw new Error(`Propriétaire de fichiers déjà inscrit : « ${ownerModule} ».`);
    this.owners.set(ownerModule, hooks);
  }

  async limits() {
    const maxMb = await this.settings.getNumber(
      'files.max_size_mb',
      DEFAULT_SETTINGS['files.max_size_mb'] as number,
    );
    const allowed = await this.settings.getJson<string[]>(
      'files.allowed_extensions',
      DEFAULT_SETTINGS['files.allowed_extensions'] as string[],
    );
    // La liste blanche générale n'admet jamais de logiciel : seul un module qui les demande les reçoit.
    const extensions = allowed
      .map((e) => e.toLowerCase())
      .filter((e) => e in KNOWN_TYPES && KNOWN_TYPES[e]!.family !== 'software');
    return { maxBytes: maxMb * MB, maxMb, extensions };
  }

  /**
   * Reçoit un fichier `multipart/form-data` (champ `file`) en flux : liste blanche, taille maximale, SHA-256,
   * puis contrôle du type réel. Le fichier reste hors de la zone servie jusqu'à l'analyse antivirus.
   */
  async receive(req: Request, options: ReceiveOptions): Promise<Received> {
    if (!req.is('multipart/form-data')) {
      throw new BadRequestException('Envoi « multipart/form-data » attendu.');
    }
    const general = await this.limits();
    const maxMb = options.maxMb ?? general.maxMb;
    const maxBytes = maxMb * MB;
    const extensions = options.extensions?.length
      ? options.extensions.map((e) => e.toLowerCase()).filter((e) => e in KNOWN_TYPES)
      : general.extensions;
    const fields: Record<string, string> = {};

    let parser: busboy.Busboy;
    try {
      parser = busboy({
        headers: req.headers,
        defParamCharset: 'utf8',
        limits: { files: 1, fileSize: maxBytes, fields: MAX_FIELDS, fieldSize: 4096, parts: 25 },
      });
    } catch {
      throw new BadRequestException('Envoi « multipart/form-data » invalide.');
    }

    const key = this.storage.newKey();
    let written: Promise<void> | undefined;
    let originalName = '';
    let rejected: Error | undefined;
    let truncated = false;
    let size = 0;
    const hash = createHash('sha256');

    const done = new Promise<void>((resolve, reject) => {
      parser.on('field', (name, value) => {
        if (/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(name)) fields[name] = value;
      });
      parser.on('file', (field, stream, info) => {
        if (field !== 'file' || written) {
          stream.resume();
          return;
        }
        // Les navigateurs encodent « " », CR et LF du nom de fichier en %22, %0D, %0A (norme HTML).
        originalName = cleanName(
          (info.filename ?? '').replace(/%22/g, '"').replace(/%0[ad]/gi, ''),
        );
        const ext = extensionOf(originalName);
        if (!originalName || !ext || !extensions.includes(ext)) {
          rejected = new UnsupportedMediaTypeException(
            `Type de fichier non autorisé. Types acceptés : ${extensions.join(', ')}.`,
          );
          stream.resume();
          return;
        }
        stream.on('limit', () => {
          truncated = true;
        });
        const meter = new Transform({
          transform(chunk: Buffer, _enc, cb) {
            size += chunk.length;
            hash.update(chunk);
            cb(null, chunk);
          },
        });
        written = this.storage.write('tmp', key, stream.pipe(meter));
        written.catch(() => undefined);
      });
      parser.on('error', reject);
      parser.on('close', resolve);
    });
    req.on('aborted', () => parser.destroy(new Error('Envoi interrompu.')));
    req.pipe(parser);

    const cleanup = () => this.storage.remove('tmp', key).catch(() => undefined);
    try {
      await done;
      await written;
    } catch {
      await cleanup();
      throw new BadRequestException('Envoi interrompu ou invalide.');
    }

    if (rejected) throw rejected;
    if (!written) throw new BadRequestException('Aucun fichier reçu (champ « file »).');
    if (truncated) {
      await cleanup();
      throw new PayloadTooLargeException(`Fichier trop volumineux (maximum ${maxMb} Mo).`);
    }
    if (size === 0) {
      await cleanup();
      throw new BadRequestException('Le fichier est vide.');
    }

    const ext = extensionOf(originalName);
    const mimeType = await this.checkRealType(key, ext);
    if (!mimeType) {
      await cleanup();
      throw new UnsupportedMediaTypeException(
        'Le contenu du fichier ne correspond pas à son extension.',
      );
    }

    const row = await this.prisma.storedFile.create({
      data: {
        storageKey: key,
        originalName,
        extension: ext,
        mimeType,
        sizeBytes: BigInt(size),
        sha256: hash.digest('hex'),
        ownerModule: options.ownerModule,
        uploadedById: options.uploadedById,
      },
    });
    await this.jobs.enqueue(SCAN_JOB, { fileId: row.id }, { maxAttempts: SCAN_ATTEMPTS });
    return { file: viewOf(row), fields };
  }

  /** Type réel par signature binaire ; `null` s'il ne correspond pas à l'extension (ES-05). */
  private async checkRealType(key: string, ext: string): Promise<string | null> {
    const known = KNOWN_TYPES[ext];
    if (!known) return null;
    const path = this.storage.localPath('tmp', key);
    const detected = await fileTypeFromFile(path);
    if (known.detected === 'text') {
      if (detected) return null;
      const fh = await open(path, 'r');
      try {
        const sample = Buffer.alloc(64 * 1024);
        const { bytesRead } = await fh.read(sample, 0, sample.length, 0);
        return looksLikeText(sample.subarray(0, bytesRead)) ? known.contentType : null;
      } finally {
        await fh.close();
      }
    }
    return detected?.mime === known.detected ? detected.mime : null;
  }

  /** Gestionnaire de la tâche d'analyse : sain → zone servie ; infecté → quarantaine. */
  async scan(fileId: string, job?: Pick<JobRecord, 'attempts' | 'maxAttempts'>): Promise<void> {
    const row = await this.prisma.storedFile.findUnique({ where: { id: fileId } });
    if (!row || row.scanStatus !== 'pending') return; // supprimé entre-temps, ou déjà analysé

    let verdict;
    try {
      verdict = await this.scanner.scan(this.storage.read('tmp', row.storageKey));
    } catch (e) {
      const message = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      if (!job || job.attempts >= job.maxAttempts) {
        await this.prisma.storedFile.update({
          where: { id: row.id },
          data: { scanStatus: 'error', scanResult: message, scannedAt: new Date() },
        });
        await this.audit.record({
          action: 'core.files.scan_failed',
          objectType: 'file',
          objectId: row.id,
          details: { name: row.originalName, ownerModule: row.ownerModule, error: message },
        });
      }
      throw e; // la file réessaie plus tard (ClamAV arrêté, délai dépassé…)
    }

    let updated: Row;
    if (verdict.infected) {
      await this.storage.move('tmp', 'quarantine', row.storageKey);
      updated = await this.prisma.storedFile.update({
        where: { id: row.id },
        data: {
          scanStatus: 'infected',
          scanResult: verdict.signature.slice(0, 200),
          scannedAt: new Date(),
          quarantinedAt: new Date(),
        },
      });
      this.log.warn(`Fichier mis en quarantaine (${verdict.signature}).`);
      await this.audit.record({
        action: 'core.files.quarantined',
        userId: row.uploadedById,
        objectType: 'file',
        objectId: row.id,
        details: {
          name: row.originalName,
          ownerModule: row.ownerModule,
          signature: verdict.signature,
          sha256: row.sha256,
        },
      });
    } else {
      await this.storage.move('tmp', 'objects', row.storageKey);
      updated = await this.prisma.storedFile.update({
        where: { id: row.id },
        data: { scanStatus: 'clean', scanResult: null, scannedAt: new Date() },
      });
    }
    await this.owners.get(row.ownerModule)?.scanned?.(viewOf(updated));
  }

  /** Relance l'analyse d'un fichier en erreur (administrateur). */
  async rescan(fileId: string, userId: string): Promise<StoredFileView> {
    const row = await this.prisma.storedFile.findUnique({ where: { id: fileId } });
    if (!row || row.scanStatus !== 'error') throw new NotFoundException('Fichier introuvable.');
    const updated = await this.prisma.storedFile.update({
      where: { id: fileId },
      data: { scanStatus: 'pending', scanResult: null, scannedAt: null },
    });
    await this.jobs.enqueue(SCAN_JOB, { fileId }, { maxAttempts: SCAN_ATTEMPTS });
    await this.audit.record({
      action: 'core.files.rescan',
      userId,
      objectType: 'file',
      objectId: fileId,
      details: { name: row.originalName },
    });
    return viewOf(updated);
  }

  async get(id: string): Promise<StoredFileView | null> {
    const row = await this.prisma.storedFile.findUnique({ where: { id } });
    return row ? viewOf(row) : null;
  }

  async getMany(ids: string[]): Promise<Map<string, StoredFileView>> {
    if (!ids.length) return new Map();
    const rows = await this.prisma.storedFile.findMany({
      where: { id: { in: [...new Set(ids)] } },
    });
    return new Map(rows.map((r) => [r.id, viewOf(r)]));
  }

  /**
   * Sert un fichier sain en téléchargement (ES-05). L'appelant a déjà vérifié le droit d'accès : le noyau ne
   * sait pas qui a le droit, seulement que le fichier est sain. Tout autre état répond 404.
   */
  async send(res: Response, id: string, downloadName?: string): Promise<void> {
    const row = await this.prisma.storedFile.findUnique({ where: { id } });
    if (!row || row.scanStatus !== 'clean') throw new NotFoundException('Fichier introuvable.');
    const name = cleanName(downloadName ?? row.originalName) || `fichier.${row.extension}`;
    const stream = this.storage.read('objects', row.storageKey);
    await new Promise<void>((resolve, reject) => {
      stream.once('open', () => resolve());
      stream.once('error', reject);
    }).catch(() => {
      throw new NotFoundException('Fichier introuvable.');
    });
    res.set({
      'Content-Type': KNOWN_TYPES[row.extension]?.contentType ?? 'application/octet-stream',
      'Content-Length': String(row.sizeBytes),
      'Content-Disposition': contentDisposition(name),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-cache',
    });
    stream.pipe(res);
    await new Promise<void>((resolve) => res.on('close', resolve));
  }

  /** Supprime définitivement un fichier (contenu et métadonnées), quel que soit son état. */
  async remove(id: string): Promise<void> {
    const row = await this.prisma.storedFile.findUnique({ where: { id } });
    if (!row) return;
    await Promise.all(
      (['tmp', 'objects', 'quarantine'] as const).map((a) =>
        this.storage.remove(a, row.storageKey),
      ),
    );
    await this.prisma.storedFile.delete({ where: { id } });
  }

  /** Purge des fichiers en quarantaine depuis plus de `files.quarantine_days` jours. */
  async purgeQuarantine(now = new Date()): Promise<number> {
    const days = await this.settings.getNumber(
      'files.quarantine_days',
      DEFAULT_SETTINGS['files.quarantine_days'] as number,
    );
    const before = new Date(now.getTime() - days * 24 * 60 * 60_000);
    const rows = await this.prisma.storedFile.findMany({
      where: { scanStatus: 'infected', quarantinedAt: { lt: before } },
      take: 500,
    });
    for (const row of rows) {
      await this.remove(row.id);
      await this.audit.record({
        action: 'core.files.quarantine_purged',
        objectType: 'file',
        objectId: row.id,
        details: { name: row.originalName, ownerModule: row.ownerModule, sha256: row.sha256 },
      });
    }
    const byOwner = new Map<string, string[]>();
    for (const r of rows) byOwner.set(r.ownerModule, [...(byOwner.get(r.ownerModule) ?? []), r.id]);
    for (const [owner, ids] of byOwner) await this.owners.get(owner)?.purged?.(ids);
    return rows.length;
  }

  /** Fichiers qui demandent l'attention de l'administrateur : en quarantaine, en erreur, en attente. */
  async listForAdmin(status: ScanState, page: number, pageSize: number) {
    const where = { scanStatus: status };
    const [total, rows] = await Promise.all([
      this.prisma.storedFile.count({ where }),
      this.prisma.storedFile.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return { items: rows.map(viewOf), total, page, pageSize };
  }
}
