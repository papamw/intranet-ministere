import {
  BadRequestException,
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
import { CategoriesService } from './categories.service.js';
import { EventsService } from './events.service.js';
import { NewsService, type Actor, type Meta } from './news.service.js';
import {
  categorySchema,
  categoryUpdateSchema,
  createPostSchema,
  eventListSchema,
  eventSchema,
  eventUpdateSchema,
  listSchema,
  mineSchema,
  moderationSchema,
  pinSchema,
  publishSchema,
  rejectSchema,
  restoreSchema,
  updatePostSchema,
} from './schemas.js';

/** Agent connecté ; un visiteur (AD-11) n'a pas d'identifiant : il n'est l'auteur de rien et ne lit que le public. */
const actorOf = (req: AuthedRequest): Actor => ({
  id: req.auth?.user.id ?? '',
  name: req.auth ? `${req.auth.user.firstName} ${req.auth.user.lastName}` : '',
  permissions: permissionsOf(req),
});
const metaOf = (req: AuthedRequest): Meta => ({ ip: req.ip });

/** Catégories d'actualités, gérées par l'administrateur (EF-20). */
@Controller('news/categories')
export class CategoriesController {
  constructor(@Inject(CategoriesService) private readonly categories: CategoriesService) {}

  @Get()
  @OpenRead()
  @RequirePermission('news.read')
  async list() {
    return { items: await this.categories.list() };
  }

  @Post()
  @RequirePermission('news.manage')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.categories.create(parseBody(categorySchema, body), req.auth!.user.id, req.ip);
  }

  @Patch(':id')
  @RequirePermission('news.manage')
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
  @RequirePermission('news.manage')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    await this.categories.remove(id, req.auth!.user.id, req.ip);
  }
}

/** Agenda de l'accueil (EF-13) : lecture pour tous, saisie par les éditeurs. */
@Controller('news/events')
export class EventsController {
  constructor(@Inject(EventsService) private readonly events: EventsService) {}

  @Get()
  @OpenRead()
  @RequirePermission('news.read')
  async upcoming(@Query() query: unknown) {
    const q = parseBody(eventListSchema, query);
    return { items: await this.events.upcoming(q.limit, q.from) };
  }

  @Post()
  @RequirePermission('news.publish')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.events.create(parseBody(eventSchema, body), req.auth!.user.id, req.ip);
  }

  @Patch(':id')
  @RequirePermission('news.publish')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.events.update(id, parseBody(eventUpdateSchema, body), req.auth!.user.id, req.ip);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('news.publish')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    await this.events.remove(id, req.auth!.user.id, req.ip);
  }
}

/**
 * Publications. Le droit de base de chaque route est celui d'un rôle (lire, rédiger, publier) ; les règles qui
 * dépendent de la publication elle-même (auteur, état, note verrouillée) sont appliquées par le service (ES-03).
 */
@Controller('news')
export class NewsController {
  constructor(@Inject(NewsService) private readonly news: NewsService) {}

  @Get()
  @OpenRead()
  @RequirePermission('news.read')
  list(@Query() query: unknown) {
    return this.news.list(parseBody(listSchema, query));
  }

  @Get('mine')
  @RequirePermission('news.submit')
  mine(@Query() query: unknown, @Req() req: AuthedRequest) {
    return this.news.mine(actorOf(req), parseBody(mineSchema, query));
  }

  @Get('moderation')
  @RequirePermission('news.publish')
  moderation(@Query() query: unknown) {
    return this.news.moderation(parseBody(moderationSchema, query));
  }

  @Get(':id')
  @OpenRead()
  @RequirePermission('news.read')
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.news.get(id, actorOf(req));
  }

  @Post()
  @RequirePermission('news.submit')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.news.create(parseBody(createPostSchema, body), actorOf(req), metaOf(req));
  }

  @Patch(':id')
  @RequirePermission('news.read')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.news.update(id, parseBody(updatePostSchema, body), actorOf(req), metaOf(req));
  }

  /** Image (`?role=image`) ou pièce jointe (`?role=attachment`, par défaut), en `multipart/form-data`. */
  @Post(':id/attachments')
  @RequirePermission('news.submit')
  addAttachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('role') role: unknown,
    @Req() req: AuthedRequest,
  ) {
    const r =
      role === 'image'
        ? 'image'
        : role === undefined || role === 'attachment'
          ? 'attachment'
          : null;
    if (!r) throw new BadRequestException('Rôle du fichier invalide.');
    return this.news.addAttachment(id, r, req, actorOf(req), metaOf(req));
  }

  @Delete(':id/attachments/:attachmentId')
  @HttpCode(204)
  @RequirePermission('news.submit')
  async removeAttachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Req() req: AuthedRequest,
  ) {
    await this.news.removeAttachment(id, attachmentId, actorOf(req), metaOf(req));
  }

  @Get(':id/attachments/:attachmentId')
  @OpenRead()
  @RequirePermission('news.read')
  async downloadAttachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ) {
    await this.news.downloadAttachment(id, attachmentId, res, actorOf(req), metaOf(req));
  }

  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermission('news.submit')
  submit(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.news.submit(id, actorOf(req), metaOf(req));
  }

  @Post(':id/withdraw')
  @HttpCode(200)
  @RequirePermission('news.submit')
  withdraw(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.news.withdraw(id, actorOf(req), metaOf(req));
  }

  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermission('news.publish')
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() req: AuthedRequest,
  ) {
    return this.news.publish(id, parseBody(publishSchema, body ?? {}), actorOf(req), metaOf(req));
  }

  @Post(':id/reject')
  @HttpCode(200)
  @RequirePermission('news.publish')
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.news.reject(id, parseBody(rejectSchema, body).reason, actorOf(req), metaOf(req));
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermission('news.publish')
  archive(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.news.archive(id, actorOf(req), metaOf(req));
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermission('news.publish')
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() req: AuthedRequest,
  ) {
    return this.news.restore(id, parseBody(restoreSchema, body ?? {}), actorOf(req), metaOf(req));
  }

  @Post(':id/pin')
  @HttpCode(200)
  @RequirePermission('news.publish')
  pin(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.news.pin(id, parseBody(pinSchema, body).pinned, actorOf(req), metaOf(req));
  }

  @Post(':id/correct')
  @RequirePermission('news.publish')
  correct(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.news.correct(id, actorOf(req), metaOf(req));
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('news.read')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    await this.news.remove(id, actorOf(req), metaOf(req));
  }
}
