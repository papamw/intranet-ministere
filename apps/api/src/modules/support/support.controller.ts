import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { permissionsOf, type AuthedRequest } from '../../core/auth/auth.types.js';
import { RequirePermission } from '../../core/auth/decorators.js';
import { parseBody } from '../../core/auth/schemas.js';
import { assignSchema, createSchema, listSchema, replySchema, statusSchema } from './schemas.js';
import { SupportService, type Actor, type Meta } from './support.service.js';

const actorOf = (req: AuthedRequest): Actor => ({
  id: req.auth!.user.id,
  name: `${req.auth!.user.firstName} ${req.auth!.user.lastName}`,
  permissions: permissionsOf(req),
});
const metaOf = (req: AuthedRequest): Meta => ({ ip: req.ip });

/** Demandes d'assistance. Tout exige une session : le support n'est pas ouvert aux visiteurs. */
@Controller('support')
export class SupportController {
  constructor(@Inject(SupportService) private readonly support: SupportService) {}

  @Get('tickets')
  @RequirePermission('support.create')
  list(@Query() query: unknown, @Req() req: AuthedRequest) {
    return this.support.list(actorOf(req), parseBody(listSchema, query));
  }

  @Post('tickets')
  @RequirePermission('support.create')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.support.create(actorOf(req), parseBody(createSchema, body), metaOf(req));
  }

  @Get('assignees')
  @RequirePermission('support.manage')
  assignees(@Req() req: AuthedRequest) {
    return this.support.assignees(actorOf(req));
  }

  @Get('tickets/:id')
  @RequirePermission('support.create')
  detail(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.support.detail(id, actorOf(req), metaOf(req));
  }

  @Post('tickets/:id/messages')
  @RequirePermission('support.create')
  reply(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.support.reply(id, actorOf(req), parseBody(replySchema, body), metaOf(req));
  }

  @Post('tickets/:id/assign')
  @HttpCode(200)
  @RequirePermission('support.manage')
  assign(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.support.assign(
      id,
      actorOf(req),
      parseBody(assignSchema, body).assigneeId,
      metaOf(req),
    );
  }

  @Post('tickets/:id/status')
  @HttpCode(200)
  @RequirePermission('support.create')
  status(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.support.setStatus(
      id,
      actorOf(req),
      parseBody(statusSchema, body).status,
      metaOf(req),
    );
  }

  /** Pièce jointe en `multipart/form-data` (champ `file`), analysée par l'antivirus avant d'être servie. */
  @Post('tickets/:id/attachments')
  @RequirePermission('support.create')
  addAttachment(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.support.addAttachment(id, req, actorOf(req), metaOf(req));
  }

  @Get('tickets/:id/attachments/:attachmentId')
  @RequirePermission('support.create')
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ) {
    await this.support.downloadAttachment(id, attachmentId, res, actorOf(req), metaOf(req));
  }
}
