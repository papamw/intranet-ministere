import {
  Controller,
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
import type { AuthedRequest } from '../auth/auth.types.js';
import { parseBody } from '../auth/schemas.js';
import { NotificationService } from './notification.service.js';

const listSchema = z.object({
  unread: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

/** Cloche de notifications (EF-05). Chaque utilisateur ne voit et ne modifie que les siennes (ES-03). */
@Controller('notifications')
export class NotificationsController {
  constructor(@Inject(NotificationService) private readonly notifications: NotificationService) {}

  @Get()
  list(@Query() query: unknown, @Req() req: AuthedRequest) {
    const q = parseBody(listSchema, query);
    return this.notifications.list(req.auth!.user.id, {
      unreadOnly: q.unread === 'true',
      page: q.page,
      pageSize: q.pageSize,
    });
  }

  @Post('read-all')
  @HttpCode(204)
  async readAll(@Req() req: AuthedRequest) {
    await this.notifications.markAllRead(req.auth!.user.id);
  }

  @Post(':id/read')
  @HttpCode(204)
  async read(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    if (!(await this.notifications.markRead(req.auth!.user.id, id)))
      throw new NotFoundException('Notification inconnue.');
  }
}
