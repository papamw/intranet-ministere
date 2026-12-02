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
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { permissionsOf, type AuthedRequest } from '../../core/auth/auth.types.js';
import { RequirePermission } from '../../core/auth/decorators.js';
import { parseBody } from '../../core/auth/schemas.js';
import { createSchema, listSchema, updateSchema } from './schemas.js';
import { DocumentationService, type Actor, type Meta } from './documentation.service.js';

const actorOf = (req: AuthedRequest): Actor => ({
  id: req.auth!.user.id,
  name: `${req.auth!.user.firstName} ${req.auth!.user.lastName}`,
  permissions: permissionsOf(req),
});
const metaOf = (req: AuthedRequest): Meta => ({ ip: req.ip });

/** Textes officiels et procédures. Tout exige une session : pas de lecture libre pour les visiteurs. */
@Controller('documentation')
export class DocumentationController {
  constructor(@Inject(DocumentationService) private readonly docs: DocumentationService) {}

  @Get('texts')
  @RequirePermission('documentation.read')
  list(@Query() query: unknown, @Req() req: AuthedRequest) {
    return this.docs.list(actorOf(req), parseBody(listSchema, query));
  }

  @Get('years')
  @RequirePermission('documentation.read')
  years(@Req() req: AuthedRequest) {
    return this.docs.years(actorOf(req));
  }

  @Post('texts')
  @RequirePermission('documentation.manage')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.docs.create(actorOf(req), parseBody(createSchema, body), metaOf(req));
  }

  @Get('texts/:id')
  @RequirePermission('documentation.read')
  detail(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.docs.detail(id, actorOf(req));
  }

  @Patch('texts/:id')
  @RequirePermission('documentation.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.docs.update(id, actorOf(req), parseBody(updateSchema, body), metaOf(req));
  }

  @Delete('texts/:id')
  @HttpCode(204)
  @RequirePermission('documentation.manage')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    await this.docs.remove(id, actorOf(req), metaOf(req));
  }

  @Post('texts/:id/publish')
  @HttpCode(200)
  @RequirePermission('documentation.manage')
  publish(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.docs.publish(id, actorOf(req), metaOf(req));
  }

  @Post('texts/:id/repeal')
  @HttpCode(200)
  @RequirePermission('documentation.manage')
  repeal(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.docs.repeal(id, actorOf(req), metaOf(req));
  }

  @Post('texts/:id/unpublish')
  @HttpCode(200)
  @RequirePermission('documentation.manage')
  unpublish(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.docs.unpublish(id, actorOf(req), metaOf(req));
  }

  /** Fichier du texte, en `multipart/form-data` (champ `file`) ; il remplace le précédent. */
  @Post('texts/:id/file')
  @RequirePermission('documentation.manage')
  addFile(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.docs.addFile(id, req, actorOf(req), metaOf(req));
  }

  @Get('texts/:id/file')
  @RequirePermission('documentation.read')
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ) {
    await this.docs.download(id, res, actorOf(req), metaOf(req));
  }
}
