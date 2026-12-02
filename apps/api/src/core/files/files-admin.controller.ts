import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { AuthedRequest } from '../auth/auth.types.js';
import { RequirePermission } from '../auth/decorators.js';
import { parseBody } from '../auth/schemas.js';
import { FilesService } from './files.service.js';

const listSchema = z.object({
  status: z.enum(['infected', 'error', 'pending']).default('infected'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

/**
 * Suivi des fichiers par l'administrateur : quarantaine, analyses en erreur ou en attente. Le contenu d'un fichier
 * en quarantaine n'est jamais servi, même à l'administrateur.
 */
@Controller('admin/files')
@RequirePermission('core.files.manage')
export class FilesAdminController {
  constructor(
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  @Get()
  list(@Query() query: unknown) {
    const q = parseBody(listSchema, query);
    return this.files.listForAdmin(q.status, q.page, q.pageSize);
  }

  @Get('limits')
  limits() {
    return this.files.limits();
  }

  @Post(':id/rescan')
  rescan(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.files.rescan(id, req.auth!.user.id);
  }

  /** Suppression définitive d'un fichier en quarantaine ou en erreur, sans attendre la purge. */
  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    const file = await this.files.get(id);
    if (!file || (file.scanStatus !== 'infected' && file.scanStatus !== 'error')) {
      throw new NotFoundException('Fichier introuvable.');
    }
    await this.files.remove(id);
    await this.audit.record({
      action: 'core.files.deleted',
      userId: req.auth!.user.id,
      objectType: 'file',
      objectId: id,
      ipAddress: req.ip,
      details: { name: file.name, status: file.scanStatus, ownerModule: file.ownerModule },
    });
  }
}
