import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** Zones du stockage : dépôt en cours, fichiers servables, quarantaine (jamais servie). */
export type StorageArea = 'tmp' | 'objects' | 'quarantine';

/**
 * Stockage des fichiers (AD-08). Les modules ne l'utilisent jamais directement : ils passent par `FilesService`.
 * La version disque peut être remplacée par un stockage compatible S3 sans toucher aux modules.
 */
export abstract class StorageService {
  /** Nom de stockage aléatoire, jamais dérivé du nom d'origine (ES-05). */
  newKey(): string {
    return randomBytes(20).toString('hex');
  }
  abstract write(area: StorageArea, key: string, data: Readable): Promise<void>;
  abstract read(area: StorageArea, key: string): Readable;
  abstract move(from: StorageArea, to: StorageArea, key: string): Promise<void>;
  abstract remove(area: StorageArea, key: string): Promise<void>;
  abstract exists(area: StorageArea, key: string): Promise<boolean>;
  /** Chemin local d'un fichier, quand le stockage en a un (détection du type réel). */
  abstract localPath(area: StorageArea, key: string): string;
}

const KEY_RE = /^[a-f0-9]{40}$/;

/** Stockage sur un volume disque : `<racine>/<zone>/<2 premiers caractères>/<clé>`. */
export class DiskStorageService extends StorageService {
  constructor(private readonly root: string) {
    super();
  }

  localPath(area: StorageArea, key: string): string {
    // La clé vient toujours du serveur ; on refuse tout de même ce qui pourrait sortir de la racine.
    if (!KEY_RE.test(key)) throw new Error('Clé de stockage invalide.');
    return join(this.root, area, key.slice(0, 2), key);
  }

  private async ensureDir(area: StorageArea, key: string) {
    await mkdir(join(this.root, area, key.slice(0, 2)), { recursive: true, mode: 0o750 });
  }

  async write(area: StorageArea, key: string, data: Readable): Promise<void> {
    await this.ensureDir(area, key);
    await pipeline(
      data,
      createWriteStream(this.localPath(area, key), { flags: 'wx', mode: 0o640 }),
    );
  }

  read(area: StorageArea, key: string): Readable {
    return createReadStream(this.localPath(area, key));
  }

  async move(from: StorageArea, to: StorageArea, key: string): Promise<void> {
    await this.ensureDir(to, key);
    await rename(this.localPath(from, key), this.localPath(to, key));
  }

  async remove(area: StorageArea, key: string): Promise<void> {
    await rm(this.localPath(area, key), { force: true });
  }

  async exists(area: StorageArea, key: string): Promise<boolean> {
    return stat(this.localPath(area, key)).then(
      () => true,
      () => false,
    );
  }
}
