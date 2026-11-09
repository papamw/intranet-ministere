import { resolve } from 'node:path';
import { Global, Module } from '@nestjs/common';
import { CONFIG, type AppConfig } from '../config/config.js';
import { FilesAdminController } from './files-admin.controller.js';
import { FilesService } from './files.service.js';
import { DiskStorageService, StorageService } from './storage.service.js';
import { ClamdScanner, VirusScanner } from './virus-scanner.js';

/** Fichiers du noyau (AD-08) : stockage, contrôle du dépôt, analyse ClamAV, téléchargement. */
@Global()
@Module({
  controllers: [FilesAdminController],
  providers: [
    {
      provide: StorageService,
      inject: [CONFIG],
      useFactory: (c: AppConfig) => new DiskStorageService(resolve(c.filesDir)),
    },
    {
      provide: VirusScanner,
      inject: [CONFIG],
      useFactory: (c: AppConfig) => new ClamdScanner(c.clamdHost, c.clamdPort, c.clamdTimeoutMs),
    },
    FilesService,
  ],
  exports: [FilesService],
})
export class FilesModule {}
