import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { permissionsOf, type AuthedRequest } from '../../core/auth/auth.types.js';
import { OpenRead, RequirePermission } from '../../core/auth/decorators.js';
import { parseBody } from '../../core/auth/schemas.js';
import type { Viewer } from './access.js';
import { DocumentsService, type Meta } from './documents.service.js';
import {
  contributorsSchema,
  createFolderSchema,
  listSchema,
  mineSchema,
  nameCheckSchema,
  spaceSchema,
  updateFileSchema,
  updateFolderSchema,
  updateSpaceSchema,
} from './schemas.js';
import { SpacesService } from './spaces.service.js';

/** Agent connecté, ou visiteur non connecté sur les routes en lecture libre (AD-11). */
const viewerOf = (req: AuthedRequest): Viewer => ({
  id: req.auth?.user.id ?? null,
  departmentId: req.auth?.user.department?.id ?? null,
  permissions: permissionsOf(req),
});
const metaOf = (req: AuthedRequest): Meta => ({
  ip: req.ip,
  name: req.auth ? `${req.auth.user.firstName} ${req.auth.user.lastName}` : 'Visiteur',
});
const uuid = new ParseUUIDPipe();

/** Espaces documentaires (EF-30). Lecture : tous ; gestion : administrateur. */
@Controller('documents/spaces')
export class SpacesController {
  constructor(
    @Inject(SpacesService) private readonly spaces: SpacesService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
  ) {}

  @Get()
  @OpenRead()
  @RequirePermission('documents.read')
  async list(@Req() req: AuthedRequest) {
    return { items: await this.spaces.list(viewerOf(req)) };
  }

  @Post()
  @RequirePermission('documents.manage')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.spaces.create(parseBody(spaceSchema, body), req.auth!.user.id, req.ip);
  }

  @Patch(':id')
  @RequirePermission('documents.manage')
  update(@Param('id', uuid) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.spaces.update(id, parseBody(updateSpaceSchema, body), req.auth!.user.id, req.ip);
  }

  @Get(':id/contributors')
  @RequirePermission('documents.manage')
  async contributors(@Param('id', uuid) id: string) {
    return { items: await this.spaces.contributors(id) };
  }

  @Put(':id/contributors')
  @RequirePermission('documents.manage')
  async setContributors(
    @Param('id', uuid) id: string,
    @Body() body: unknown,
    @Req() req: AuthedRequest,
  ) {
    const { userIds } = parseBody(contributorsSchema, body);
    return { items: await this.spaces.setContributors(id, userIds, req.auth!.user.id, req.ip) };
  }

  /** Contenu d'un dossier (ou de la racine) : dossiers, puis fichiers filtrés, triés, paginés (EF-31). */
  @Get(':id/files')
  @OpenRead()
  @RequirePermission('documents.read')
  files(@Param('id', uuid) id: string, @Query() query: unknown, @Req() req: AuthedRequest) {
    return this.documents.list(viewerOf(req), id, parseBody(listSchema, query));
  }

  @Get(':id/name-check')
  @RequirePermission('documents.upload')
  nameCheck(@Param('id', uuid) id: string, @Query() query: unknown, @Req() req: AuthedRequest) {
    const q = parseBody(nameCheckSchema, query);
    return this.documents.nameCheck(viewerOf(req), id, q.name, q.folderId);
  }

  /** Dépôt (EF-32) : `multipart/form-data`, champ `file`, puis `accessLevel`, `folderId`, `replace`… */
  @Post(':id/files')
  @RequirePermission('documents.upload')
  upload(@Param('id', uuid) id: string, @Req() req: AuthedRequest) {
    return this.documents.upload(viewerOf(req), id, req, metaOf(req));
  }

  @Post(':id/folders')
  @RequirePermission('documents.upload')
  createFolder(@Param('id', uuid) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.documents.createFolder(
      viewerOf(req),
      id,
      parseBody(createFolderSchema, body),
      metaOf(req),
    );
  }
}

/** Fichiers : lecture, téléchargement, organisation, corbeille (EF-33 à EF-37). */
@Controller('documents')
export class DocumentsController {
  constructor(@Inject(DocumentsService) private readonly documents: DocumentsService) {}

  @Get('mine')
  @RequirePermission('documents.read')
  mine(@Query() query: unknown, @Req() req: AuthedRequest) {
    return this.documents.mine(viewerOf(req), parseBody(mineSchema, query));
  }

  @Get('trash')
  @RequirePermission('documents.read')
  trash(@Req() req: AuthedRequest) {
    return this.documents.trash(viewerOf(req));
  }

  @Get('recipients')
  @RequirePermission('documents.upload')
  recipients(@Query() query: unknown) {
    const { q } = parseBody(z.object({ q: z.string().max(80).default('') }), query);
    return this.documents.recipients(q);
  }

  @Get('files/:id')
  @OpenRead()
  @RequirePermission('documents.read')
  detail(@Param('id', uuid) id: string, @Req() req: AuthedRequest) {
    return this.documents.detail(viewerOf(req), id);
  }

  @Get('files/:id/download')
  @OpenRead()
  @RequirePermission('documents.read')
  async download(@Param('id', uuid) id: string, @Req() req: AuthedRequest, @Res() res: Response) {
    await this.documents.download(viewerOf(req), id, res, metaOf(req));
  }

  @Get('files/:id/versions/:versionId/download')
  @OpenRead()
  @RequirePermission('documents.read')
  async downloadVersion(
    @Param('id', uuid) id: string,
    @Param('versionId', uuid) versionId: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ) {
    await this.documents.download(viewerOf(req), id, res, metaOf(req), versionId);
  }

  @Patch('files/:id')
  @RequirePermission('documents.read')
  update(@Param('id', uuid) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.documents.update(viewerOf(req), id, parseBody(updateFileSchema, body), metaOf(req));
  }

  @Delete('files/:id')
  @HttpCode(204)
  @RequirePermission('documents.read')
  async remove(@Param('id', uuid) id: string, @Req() req: AuthedRequest) {
    await this.documents.remove(viewerOf(req), id, metaOf(req));
  }

  @Post('files/:id/restore')
  @HttpCode(200)
  @RequirePermission('documents.read')
  restore(@Param('id', uuid) id: string, @Req() req: AuthedRequest) {
    return this.documents.restoreFile(viewerOf(req), id, metaOf(req));
  }

  @Patch('folders/:id')
  @RequirePermission('documents.upload')
  updateFolder(@Param('id', uuid) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.documents.updateFolder(
      viewerOf(req),
      id,
      parseBody(updateFolderSchema, body),
      metaOf(req),
    );
  }

  @Delete('folders/:id')
  @HttpCode(204)
  @RequirePermission('documents.upload')
  async removeFolder(@Param('id', uuid) id: string, @Req() req: AuthedRequest) {
    await this.documents.removeFolder(viewerOf(req), id, metaOf(req));
  }

  @Post('folders/:id/restore')
  @HttpCode(200)
  @RequirePermission('documents.upload')
  restoreFolder(@Param('id', uuid) id: string, @Req() req: AuthedRequest) {
    return this.documents.restoreFolder(viewerOf(req), id, metaOf(req));
  }
}
