import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { permissionsOf, type AuthedRequest } from '../../core/auth/auth.types.js';
import { RequirePermission } from '../../core/auth/decorators.js';
import { parseBody } from '../../core/auth/schemas.js';
import {
  availabilitySchema,
  bookingSchema,
  bookingUpdateSchema,
  cancelSchema,
  roomSchema,
  roomUpdateSchema,
} from './schemas.js';
import { RoomsService, type Actor, type Meta } from './rooms.service.js';

const actorOf = (req: AuthedRequest): Actor => ({
  id: req.auth!.user.id,
  name: `${req.auth!.user.firstName} ${req.auth!.user.lastName}`,
  permissions: permissionsOf(req),
});
const metaOf = (req: AuthedRequest): Meta => ({ ip: req.ip });

/** Salles et réservations. Tout exige une session : le module n'est pas ouvert aux visiteurs. */
@Controller('rooms')
export class RoomsController {
  constructor(@Inject(RoomsService) private readonly rooms: RoomsService) {}

  @Get()
  @RequirePermission('rooms.read')
  list(@Req() req: AuthedRequest) {
    return this.rooms.listRooms(actorOf(req));
  }

  @Post()
  @RequirePermission('rooms.manage')
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.rooms.createRoom(actorOf(req), parseBody(roomSchema, body), metaOf(req));
  }

  // Routes fixes avant `:id`.
  @Get('availability')
  @RequirePermission('rooms.read')
  availability(@Query() query: unknown, @Req() req: AuthedRequest) {
    return this.rooms.availability(
      actorOf(req),
      parseBody(availabilitySchema, query).date ?? new Date().toISOString().slice(0, 10),
    );
  }

  @Get('bookings/mine')
  @RequirePermission('rooms.book')
  mine(@Req() req: AuthedRequest) {
    return this.rooms.mine(actorOf(req));
  }

  @Post('bookings')
  @RequirePermission('rooms.book')
  book(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.rooms.book(actorOf(req), parseBody(bookingSchema, body), metaOf(req));
  }

  @Patch('bookings/:id')
  @RequirePermission('rooms.book')
  updateBooking(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() req: AuthedRequest,
  ) {
    return this.rooms.updateBooking(
      id,
      actorOf(req),
      parseBody(bookingUpdateSchema, body),
      metaOf(req),
    );
  }

  @Post('bookings/:id/cancel')
  @HttpCode(200)
  @RequirePermission('rooms.book')
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.rooms.cancel(id, actorOf(req), parseBody(cancelSchema, body ?? {}), metaOf(req));
  }

  @Patch(':id')
  @RequirePermission('rooms.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.rooms.updateRoom(id, actorOf(req), parseBody(roomUpdateSchema, body), metaOf(req));
  }
}
