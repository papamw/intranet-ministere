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
import { OpenRead, RequirePermission } from '../../core/auth/decorators.js';
import { parseBody } from '../../core/auth/schemas.js';
import {
  candidatesSchema,
  createSchema,
  listSchema,
  managerSchema,
  updateSchema,
} from './schemas.js';
import { StatisticsService, type Actor, type Meta } from './statistics.service.js';

const actorOf = (req: AuthedRequest): Actor => ({
  id: req.auth?.user.id ?? null,
  permissions: permissionsOf(req),
});
const metaOf = (req: AuthedRequest): Meta => ({ ip: req.ip });

/**
 * Publications statistiques. La lecture est libre (visiteurs compris). Les routes de gestion exigent une session et
 * `statistics.read` ; le service vérifie ensuite que l'agent est responsable (liste du module ou `statistics.manage`).
 */
@Controller('statistics')
export class StatisticsController {
  constructor(@Inject(StatisticsService) private readonly stats: StatisticsService) {}

  @Get('me')
  @OpenRead()
  @RequirePermission('statistics.read')
  me(@Req() req: AuthedRequest) {
    return this.stats.abilities(actorOf(req));
  }

  @Get('publications')
  @OpenRead()
  @RequirePermission('statistics.read')
  list(@Query() query: unknown, @Req() req: AuthedRequest) {
    return this.stats.list(actorOf(req), parseBody(listSchema, query));
  }

  @Get('years')
  @OpenRead()
  @RequirePermission('statistics.read')
  years() {
    return this.stats.years();
  }

  @Post('publications')
  @RequirePermission('statistics.read')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.stats.create(actorOf(req), parseBody(createSchema, body), metaOf(req));
  }

  @Get('publications/:id')
  @OpenRead()
  @RequirePermission('statistics.read')
  detail(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.stats.detail(id, actorOf(req));
  }

  @Patch('publications/:id')
  @RequirePermission('statistics.read')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.stats.update(id, actorOf(req), parseBody(updateSchema, body), metaOf(req));
  }

  @Delete('publications/:id')
  @HttpCode(204)
  @RequirePermission('statistics.read')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    await this.stats.remove(id, actorOf(req), metaOf(req));
  }

  @Post('publications/:id/publish')
  @HttpCode(200)
  @RequirePermission('statistics.read')
  publish(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.stats.publish(id, actorOf(req), metaOf(req));
  }

  @Post('publications/:id/unpublish')
  @HttpCode(200)
  @RequirePermission('statistics.read')
  unpublish(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.stats.unpublish(id, actorOf(req), metaOf(req));
  }

  /** Fichier de la publication, en `multipart/form-data` (champ `file`) ; il remplace le précédent. */
  @Post('publications/:id/file')
  @RequirePermission('statistics.read')
  addFile(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.stats.addFile(id, req, actorOf(req), metaOf(req));
  }

  @Get('publications/:id/file')
  @OpenRead()
  @RequirePermission('statistics.read')
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ) {
    await this.stats.download(id, res, actorOf(req), metaOf(req));
  }

  @Get('managers')
  @RequirePermission('statistics.manage')
  managers() {
    return this.stats.managers();
  }

  @Get('candidates')
  @RequirePermission('statistics.manage')
  candidates(@Query() query: unknown) {
    return this.stats.candidates(parseBody(candidatesSchema, query).q);
  }

  @Post('managers')
  @HttpCode(200)
  @RequirePermission('statistics.manage')
  addManager(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.stats.addManager(parseBody(managerSchema, body).userId, actorOf(req), metaOf(req));
  }

  @Delete('managers/:userId')
  @HttpCode(204)
  @RequirePermission('statistics.manage')
  async removeManager(@Param('userId', ParseUUIDPipe) userId: string, @Req() req: AuthedRequest) {
    await this.stats.removeManager(userId, actorOf(req), metaOf(req));
  }
}
