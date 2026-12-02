import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../../core/audit/audit.service.js';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';
import { NotificationService } from '../../core/notifications/notification.service.js';
import { SettingsService } from '../../core/settings/settings.service.js';
import type { RoomsBooking, RoomsRoom } from '../../generated/prisma/client.js';

export const MANAGE = 'rooms.manage';
export const SLOT_MINUTES = 30;
const MINUTE = 60_000;

export interface Actor {
  id: string;
  name: string;
  permissions: string[];
}
export interface Meta {
  ip?: string;
}
const isManager = (a: Actor) => a.permissions.includes(MANAGE);

/**
 * Règles de réservation (SAL-02, SAL-03). Fuseau Africa/Dakar = UTC+0 toute l'année : les heures d'ouverture se
 * lisent donc directement en UTC. Paramètres (table `settings`) : `rooms.opening_hour` (8), `rooms.closing_hour` (18),
 * `rooms.max_hours` (4).
 */
@Injectable()
export class RoomsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(SettingsService) private readonly settings: SettingsService,
  ) {}

  private async rules() {
    const [open, close, maxHours] = await Promise.all([
      this.settings.getNumber('rooms.opening_hour', 8),
      this.settings.getNumber('rooms.closing_hour', 18),
      this.settings.getNumber('rooms.max_hours', 4),
    ]);
    return { open, close, maxHours };
  }

  private async record(
    action: string,
    actor: Actor,
    meta: Meta,
    objectType: string,
    id: string,
    details?: Record<string, unknown>,
  ) {
    await this.audit.record({
      action: `rooms.${action}`,
      userId: actor.id,
      ipAddress: meta.ip,
      objectType,
      objectId: id,
      details,
    });
  }

  private roomView(r: RoomsRoom) {
    return {
      id: r.id,
      name: r.name,
      building: r.building,
      floor: r.floor,
      capacity: r.capacity,
      equipment: r.equipment,
      active: r.active,
    };
  }

  // ------------------------------------------------------------------ salles (SAL-01)

  async listRooms(actor: Actor) {
    const rooms = await this.prisma.roomsRoom.findMany({
      where: isManager(actor) ? {} : { active: true },
      orderBy: [{ building: 'asc' }, { name: 'asc' }],
    });
    return { items: rooms.map((r) => this.roomView(r)) };
  }

  async createRoom(
    actor: Actor,
    input: {
      name: string;
      building: string;
      floor: string;
      capacity: number;
      equipment: string[];
      active?: boolean;
    },
    meta: Meta,
  ) {
    const exists = await this.prisma.roomsRoom.findUnique({ where: { name: input.name } });
    if (exists) throw new ConflictException('Une salle porte déjà ce nom.');
    const room = await this.prisma.roomsRoom.create({ data: input });
    await this.record('room_created', actor, meta, 'rooms_room', room.id, {
      name: room.name,
      capacity: room.capacity,
    });
    return this.roomView(room);
  }

  async updateRoom(
    id: string,
    actor: Actor,
    input: Partial<{
      name: string;
      building: string;
      floor: string;
      capacity: number;
      equipment: string[];
      active: boolean;
    }>,
    meta: Meta,
  ) {
    const room = await this.prisma.roomsRoom.findUnique({ where: { id } });
    if (!room) throw new NotFoundException('Salle introuvable.');
    if (input.name && input.name !== room.name) {
      const clash = await this.prisma.roomsRoom.findUnique({ where: { name: input.name } });
      if (clash) throw new ConflictException('Une salle porte déjà ce nom.');
    }
    const updated = await this.prisma.roomsRoom.update({ where: { id }, data: input });
    await this.record('room_updated', actor, meta, 'rooms_room', id, {
      fields: Object.keys(input),
    });
    return this.roomView(updated);
  }

  // ------------------------------------------------------------------ disponibilités (SAL-02)

  /**
   * Occupation d'une journée. Un agent voit « occupée » seulement ; l'objet et le demandeur ne sont montrés qu'au
   * demandeur et aux gestionnaires (décision du 25/11/2026 : une réunion peut être confidentielle).
   */
  async availability(actor: Actor, date: string) {
    const day = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) {
      throw new BadRequestException('Date invalide.');
    }
    const next = new Date(day.getTime() + 24 * 60 * MINUTE);
    const [rules, rooms, bookings] = await Promise.all([
      this.rules(),
      this.prisma.roomsRoom.findMany({
        where: { active: true },
        orderBy: [{ building: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.roomsBooking.findMany({
        where: { status: 'confirmed', startsAt: { lt: next }, endsAt: { gt: day } },
        orderBy: { startsAt: 'asc' },
      }),
    ]);
    const requesters = await this.names(
      bookings.filter((b) => b.userId === actor.id || isManager(actor)).map((b) => b.userId),
    );
    return {
      date,
      openHour: rules.open,
      closeHour: rules.close,
      maxHours: rules.maxHours,
      slotMinutes: SLOT_MINUTES,
      rooms: rooms.map((r) => ({
        ...this.roomView(r),
        busy: bookings
          .filter((b) => b.roomId === r.id)
          .map((b) => {
            const mine = b.userId === actor.id;
            const detail = mine || isManager(actor);
            return {
              startsAt: b.startsAt.toISOString(),
              endsAt: b.endsAt.toISOString(),
              mine,
              ...(detail
                ? { id: b.id, title: b.title, requester: requesters.get(b.userId) ?? null }
                : {}),
            };
          }),
      })),
    };
  }

  private async names(ids: string[]) {
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, firstName: true, lastName: true },
    });
    return new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`]));
  }

  // ------------------------------------------------------------------ réservations (SAL-03, SAL-04)

  private async validate(room: RoomsRoom, startsAt: Date, endsAt: Date, attendees: number) {
    const rules = await this.rules();
    if (!room.active) throw new BadRequestException('Cette salle n’est plus réservable.');
    const aligned = (d: Date) =>
      d.getUTCSeconds() === 0 &&
      d.getUTCMilliseconds() === 0 &&
      d.getUTCMinutes() % SLOT_MINUTES === 0;
    if (!aligned(startsAt) || !aligned(endsAt)) {
      throw new BadRequestException(
        `Les créneaux se réservent par tranches de ${SLOT_MINUTES} minutes.`,
      );
    }
    if (endsAt <= startsAt) throw new BadRequestException('La fin doit suivre le début.');
    if (startsAt.getTime() < Date.now())
      throw new BadRequestException('Ce créneau est déjà passé.');
    const dayStart = Date.UTC(
      startsAt.getUTCFullYear(),
      startsAt.getUTCMonth(),
      startsAt.getUTCDate(),
    );
    const opens = dayStart + rules.open * 60 * MINUTE;
    const closes = dayStart + rules.close * 60 * MINUTE;
    if (startsAt.getTime() < opens || endsAt.getTime() > closes) {
      throw new BadRequestException(
        `Réservation possible de ${rules.open} h à ${rules.close} h, le même jour.`,
      );
    }
    if ((endsAt.getTime() - startsAt.getTime()) / (60 * MINUTE) > rules.maxHours) {
      throw new BadRequestException(`Durée maximale : ${rules.maxHours} h.`);
    }
    if (attendees > room.capacity) {
      throw new BadRequestException(`Cette salle accueille ${room.capacity} personnes au plus.`);
    }
  }

  /** La contrainte d'exclusion de la base est l'arbitre : elle tient même sous requêtes simultanées. */
  private overlaps(error: unknown): boolean {
    return /rooms_bookings_no_overlap|23P01/.test(
      `${(error as Error)?.message ?? ''} ${JSON.stringify((error as { meta?: unknown })?.meta ?? {})}`,
    );
  }

  private bookingView(b: RoomsBooking, room?: RoomsRoom) {
    return {
      id: b.id,
      roomId: b.roomId,
      ...(room ? { room: { id: room.id, name: room.name, building: room.building } } : {}),
      title: b.title,
      startsAt: b.startsAt.toISOString(),
      endsAt: b.endsAt.toISOString(),
      attendees: b.attendees,
      status: b.status,
    };
  }

  async book(
    actor: Actor,
    input: { roomId: string; title: string; startsAt: string; endsAt: string; attendees: number },
    meta: Meta,
  ) {
    const room = await this.prisma.roomsRoom.findUnique({ where: { id: input.roomId } });
    if (!room) throw new NotFoundException('Salle introuvable.');
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    await this.validate(room, startsAt, endsAt, input.attendees);
    try {
      const booking = await this.prisma.roomsBooking.create({
        data: {
          roomId: room.id,
          userId: actor.id,
          title: input.title,
          startsAt,
          endsAt,
          attendees: input.attendees,
        },
      });
      await this.record('booking_created', actor, meta, 'rooms_booking', booking.id, {
        room: room.name,
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
      });
      return this.bookingView(booking, room);
    } catch (e) {
      if (this.overlaps(e)) throw new ConflictException('Ce créneau est déjà réservé.');
      throw e;
    }
  }

  private async loadBooking(id: string) {
    const booking = await this.prisma.roomsBooking.findUnique({
      where: { id },
      include: { room: true },
    });
    if (!booking) throw new NotFoundException('Réservation introuvable.');
    return booking;
  }

  async updateBooking(
    id: string,
    actor: Actor,
    input: Partial<{ title: string; startsAt: string; endsAt: string; attendees: number }>,
    meta: Meta,
  ) {
    const current = await this.loadBooking(id);
    // Réservation d'autrui : 404, comme si elle n'existait pas (seule l'annulation par un gestionnaire est permise).
    if (current.userId !== actor.id) throw new NotFoundException('Réservation introuvable.');
    if (current.status !== 'confirmed')
      throw new ConflictException('Cette réservation est annulée.');
    if (current.endsAt.getTime() < Date.now())
      throw new ConflictException('Cette réunion est passée.');
    const startsAt = input.startsAt ? new Date(input.startsAt) : current.startsAt;
    const endsAt = input.endsAt ? new Date(input.endsAt) : current.endsAt;
    const attendees = input.attendees ?? current.attendees;
    await this.validate(current.room, startsAt, endsAt, attendees);
    try {
      const updated = await this.prisma.roomsBooking.update({
        where: { id },
        data: { title: input.title ?? current.title, startsAt, endsAt, attendees },
      });
      await this.record('booking_updated', actor, meta, 'rooms_booking', id, {
        room: current.room.name,
        startsAt,
        endsAt,
      });
      return this.bookingView(updated, current.room);
    } catch (e) {
      if (this.overlaps(e)) throw new ConflictException('Ce créneau est déjà réservé.');
      throw e;
    }
  }

  async cancel(id: string, actor: Actor, input: { reason?: string }, meta: Meta) {
    const current = await this.loadBooking(id);
    const own = current.userId === actor.id;
    if (!own && !isManager(actor)) throw new NotFoundException('Réservation introuvable.');
    if (current.status !== 'confirmed')
      throw new ConflictException('Cette réservation est déjà annulée.');
    if (!own && (input.reason?.length ?? 0) < 3) {
      throw new BadRequestException('Indiquez le motif de l’annulation (3 caractères au moins).');
    }
    const updated = await this.prisma.roomsBooking.update({
      where: { id },
      data: {
        status: 'cancelled',
        cancelledBy: actor.id,
        cancelReason: input.reason || null,
        cancelledAt: new Date(),
      },
    });
    await this.record('booking_cancelled', actor, meta, 'rooms_booking', id, {
      room: current.room.name,
      startsAt: current.startsAt,
      byManager: !own,
      ...(input.reason ? { reason: input.reason } : {}),
    });
    if (!own) {
      await this.notifications.notifyUsers('rooms.cancelled', [current.userId], {
        content: `Votre réservation de « ${current.room.name} » du ${current.startsAt
          .toISOString()
          .slice(
            0,
            10,
          )} à ${current.startsAt.toISOString().slice(11, 16)} a été annulée : ${input.reason}`,
        link: '/salles/mes-reservations',
      });
    }
    return this.bookingView(updated, current.room);
  }

  /** « Mes réservations » : à venir et passées des 30 derniers jours (annulées comprises, pour l'historique). */
  async mine(actor: Actor) {
    const since = new Date(Date.now() - 30 * 24 * 60 * MINUTE);
    const rows = await this.prisma.roomsBooking.findMany({
      where: { userId: actor.id, endsAt: { gte: since } },
      include: { room: true },
      orderBy: { startsAt: 'asc' },
    });
    return {
      items: rows.map((b) => ({
        ...this.bookingView(b, b.room),
        ...(b.status === 'cancelled' ? { cancelReason: b.cancelReason } : {}),
      })),
    };
  }
}
