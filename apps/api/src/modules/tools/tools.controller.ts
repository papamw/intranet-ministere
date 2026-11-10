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
import type { Request, Response } from 'express';
import { permissionsOf, type AuthedRequest } from '../../core/auth/auth.types.js';
import { OpenRead, RequirePermission } from '../../core/auth/decorators.js';
import { parseBody } from '../../core/auth/schemas.js';
import { CategoriesService } from './categories.service.js';
import { RequestsService } from './requests.service.js';
import {
  categorySchema,
  categoryUpdateSchema,
  listSchema,
  requestAnswerSchema,
  requestListSchema,
  requestSchema,
  toolSchema,
  toolUpdateSchema,
} from './schemas.js';
import { ToolsService, type Actor, type Meta } from './tools.service.js';

/** Un visiteur (AD-11) n'a pas d'identifiant : il lit le catalogue et télécharge, rien d'autre. */
const actorOf = (req: AuthedRequest): Actor => ({
  id: req.auth?.user.id ?? '',
  manage: permissionsOf(req).includes('tools.manage'),
});
const metaOf = (req: AuthedRequest): Meta => ({ ip: req.ip });

@Controller('tools/categories')
export class CategoriesController {
  constructor(@Inject(CategoriesService) private readonly categories: CategoriesService) {}

  @Get()
  @OpenRead()
  @RequirePermission('tools.read')
  async list() {
    return { items: await this.categories.list() };
  }

  @Post()
  @RequirePermission('tools.manage')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.categories.create(parseBody(categorySchema, body), req.auth!.user.id, req.ip);
  }

  @Patch(':id')
  @RequirePermission('tools.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.categories.update(
      id,
      parseBody(categoryUpdateSchema, body),
      req.auth!.user.id,
      req.ip,
    );
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('tools.manage')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    await this.categories.remove(id, req.auth!.user.id, req.ip);
  }
}

@Controller('tools/requests')
export class RequestsController {
  constructor(@Inject(RequestsService) private readonly requests: RequestsService) {}

  @Post()
  @RequirePermission('tools.request')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.requests.create(parseBody(requestSchema, body), actorOf(req), metaOf(req));
  }

  /** L'administrateur voit toutes les demandes ; un agent, les siennes. */
  @Get()
  @RequirePermission('tools.request')
  list(@Query() query: unknown, @Req() req: AuthedRequest) {
    return this.requests.list(actorOf(req), parseBody(requestListSchema, query));
  }

  @Patch(':id')
  @RequirePermission('tools.manage')
  answer(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.requests.answer(
      id,
      parseBody(requestAnswerSchema, body),
      actorOf(req),
      metaOf(req),
    );
  }
}

@Controller('tools')
export class ToolsController {
  constructor(@Inject(ToolsService) private readonly tools: ToolsService) {}

  @Get()
  @OpenRead()
  @RequirePermission('tools.read')
  list(@Query() query: unknown, @Req() req: AuthedRequest) {
    return this.tools.list(actorOf(req), parseBody(listSchema, query).category);
  }

  @Post()
  @RequirePermission('tools.manage')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.tools.create(parseBody(toolSchema, body), actorOf(req), metaOf(req));
  }

  @Get(':id')
  @OpenRead()
  @RequirePermission('tools.read')
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.tools.get(id, actorOf(req));
  }

  @Patch(':id')
  @RequirePermission('tools.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.tools.update(id, parseBody(toolUpdateSchema, body), actorOf(req), metaOf(req));
  }

  /** Dépôt d'une version : `multipart/form-data`, champs `file` et `version`. */
  @Post(':id/versions')
  @RequirePermission('tools.manage')
  addVersion(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request & AuthedRequest) {
    return this.tools.addVersion(id, req, actorOf(req), metaOf(req));
  }

  @Delete(':id/versions/:versionId')
  @HttpCode(204)
  @RequirePermission('tools.manage')
  async removeVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @Req() req: AuthedRequest,
  ) {
    await this.tools.removeVersion(id, versionId, actorOf(req), metaOf(req));
  }

  /** Dernière version saine. Ouvert à tous, visiteurs compris (décision du 10/11/2026) : les logiciels validés sont à la portée de chacun. */
  @Get(':id/download')
  @OpenRead()
  @RequirePermission('tools.read')
  async downloadLatest(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ) {
    await this.tools.download(id, undefined, res, actorOf(req), metaOf(req));
  }

  @Get(':id/versions/:versionId/download')
  @OpenRead()
  @RequirePermission('tools.read')
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ) {
    await this.tools.download(id, versionId, res, actorOf(req), metaOf(req));
  }
}
