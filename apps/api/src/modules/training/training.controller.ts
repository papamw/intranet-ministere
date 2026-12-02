import {
  Body,
  Controller,
  Get,
  Header,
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
import { permissionsOf, type AuthedRequest } from '../../core/auth/auth.types.js';
import { RequirePermission } from '../../core/auth/decorators.js';
import { parseBody } from '../../core/auth/schemas.js';
import { RateLimit } from '../../core/security/rate-limit.js';
import {
  attendanceSchema,
  courseSchema,
  courseUpdateSchema,
  listSchema,
  sessionSchema,
  sessionUpdateSchema,
} from './schemas.js';
import { TrainingService, type Actor, type Meta } from './training.service.js';

const actorOf = (req: AuthedRequest): Actor => ({
  id: req.auth!.user.id,
  name: `${req.auth!.user.firstName} ${req.auth!.user.lastName}`,
  permissions: permissionsOf(req),
});
const metaOf = (req: AuthedRequest): Meta => ({ ip: req.ip });

/** Formations. Tout exige une session : le catalogue est réservé aux agents connectés. */
@Controller('training')
export class TrainingController {
  constructor(@Inject(TrainingService) private readonly training: TrainingService) {}

  @Get('courses')
  @RequirePermission('training.read')
  list(@Query() query: unknown, @Req() req: AuthedRequest) {
    return this.training.list(actorOf(req), parseBody(listSchema, query));
  }

  @Post('courses')
  @RequirePermission('training.manage')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.training.createCourse(actorOf(req), parseBody(courseSchema, body), metaOf(req));
  }

  @Get('courses/:id')
  @RequirePermission('training.read')
  detail(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.training.detail(id, actorOf(req));
  }

  @Patch('courses/:id')
  @RequirePermission('training.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.training.updateCourse(
      id,
      actorOf(req),
      parseBody(courseUpdateSchema, body),
      metaOf(req),
    );
  }

  @Post('courses/:id/sessions')
  @RequirePermission('training.manage')
  addSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() req: AuthedRequest,
  ) {
    return this.training.createSession(
      id,
      actorOf(req),
      parseBody(sessionSchema, body),
      metaOf(req),
    );
  }

  @Patch('sessions/:id')
  @RequirePermission('training.manage')
  updateSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() req: AuthedRequest,
  ) {
    return this.training.updateSession(
      id,
      actorOf(req),
      parseBody(sessionUpdateSchema, body),
      metaOf(req),
    );
  }

  @Post('sessions/:id/cancel')
  @HttpCode(200)
  @RequirePermission('training.manage')
  cancelSession(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.training.cancelSession(id, actorOf(req), metaOf(req));
  }

  @Post('sessions/:id/enroll')
  @HttpCode(200)
  @RequirePermission('training.read')
  enroll(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.training.enroll(id, actorOf(req), metaOf(req));
  }

  @Post('sessions/:id/unenroll')
  @HttpCode(200)
  @RequirePermission('training.read')
  unenroll(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    return this.training.unenroll(id, actorOf(req), metaOf(req));
  }

  @Get('sessions/:id/enrollments')
  @RequirePermission('training.manage')
  enrollments(@Param('id', ParseUUIDPipe) id: string) {
    return this.training.enrollments(id);
  }

  @Put('sessions/:id/attendance')
  @RequirePermission('training.manage')
  attendance(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() req: AuthedRequest,
  ) {
    return this.training.recordAttendance(
      id,
      actorOf(req),
      parseBody(attendanceSchema, body).entries,
      metaOf(req),
    );
  }

  @Get('sessions/:id/export')
  @RateLimit({ name: 'training-export', max: 30, windowSeconds: 3600, by: 'account' })
  @RequirePermission('training.manage')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async export(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ) {
    const { csv, filename } = await this.training.exportCsv(id, actorOf(req), metaOf(req));
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }
}
