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
import { ApplicationsService, type Actor, type Meta } from './applications.service.js';
import { DomainsService } from './domains.service.js';
import { IdeasService } from './ideas.service.js';
import {
  appSchema,
  appUpdateSchema,
  domainSchema,
  domainUpdateSchema,
  ideaAnswerSchema,
  ideaListSchema,
  ideaSchema,
  listSchema,
} from './schemas.js';

/** Un visiteur (AD-11) n'a pas d'identifiant : il lit les fiches, rien d'autre. */
const actorOf = (req: AuthedRequest): Actor => ({
  id: req.auth?.user.id ?? '',
  manage: permissionsOf(req).includes('applications.manage'),
});
const metaOf = (req: AuthedRequest): Meta => ({ ip: req.ip });

@Controller('applications/domains')
export class DomainsController {
  constructor(@Inject(DomainsService) private readonly domains: DomainsService) {}

  @Get()
  @OpenRead()
  @RequirePermission('applications.read')
  async list(@Req() req: AuthedRequest) {
    return { items: await this.domains.list(actorOf(req).manage) };
  }

  @Post()
  @RequirePermission('applications.manage')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.domains.create(parseBody(domainSchema, body), req.auth!.user.id, req.ip);
  }

  @Patch(':id')
  @RequirePermission('applications.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.domains.update(id, parseBody(domainUpdateSchema, body), req.auth!.user.id, req.ip);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('applications.manage')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    await this.domains.remove(id, req.auth!.user.id, req.ip);
  }
}

@Controller('applications/ideas')
export class IdeasController {
  constructor(@Inject(IdeasService) private readonly ideas: IdeasService) {}

  @Post()
  @RequirePermission('applications.suggest')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.ideas.create(parseBody(ideaSchema, body), actorOf(req), metaOf(req));
  }

  @Get()
  @RequirePermission('applications.suggest')
  list(@Query() query: unknown, @Req() req: AuthedRequest) {
    return this.ideas.list(actorOf(req), parseBody(ideaListSchema, query));
  }

  @Patch(':id')
  @RequirePermission('applications.manage')
  answer(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.ideas.answer(id, parseBody(ideaAnswerSchema, body), actorOf(req), metaOf(req));
  }
}

@Controller('applications')
export class ApplicationsController {
  constructor(@Inject(ApplicationsService) private readonly apps: ApplicationsService) {}

  @Get()
  @OpenRead()
  @RequirePermission('applications.read')
  list(@Query() query: unknown, @Req() req: AuthedRequest) {
    return this.apps.list(actorOf(req), parseBody(listSchema, query).domain);
  }

  @Post()
  @RequirePermission('applications.manage')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.apps.create(parseBody(appSchema, body), actorOf(req), metaOf(req));
  }

  @Patch(':id')
  @RequirePermission('applications.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.apps.update(id, parseBody(appUpdateSchema, body), actorOf(req), metaOf(req));
  }

  /** Compte le clic puis redirige vers l'adresse de l'application (EF-51). */
  @Get(':id/open')
  @OpenRead()
  @RequirePermission('applications.read')
  async open(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ) {
    const url = await this.apps.open(id, actorOf(req));
    res.set('Cache-Control', 'no-store').redirect(302, url);
  }
}
