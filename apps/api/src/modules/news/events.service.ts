import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../core/audit/audit.service.js';
import { PRISMA } from '../../core/database/database.module.js';
import type { PrismaClient } from '../../core/database/prisma-client.js';

type EventRow = {
  id: string;
  title: string;
  eventDate: Date;
  eventTime: string | null;
  location: string | null;
};

export const toEventDto = (e: EventRow) => ({
  id: e.id,
  title: e.title,
  date: e.eventDate.toISOString().slice(0, 10),
  time: e.eventTime,
  location: e.location,
});

const today = () => new Date(new Date().toISOString().slice(0, 10)); // minuit UTC = minuit à Dakar (UTC+0)

/** Agenda de l'accueil (EF-13) : événements saisis par les éditeurs. */
@Injectable()
export class EventsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Événements à venir (à partir d'aujourd'hui), les plus proches d'abord. */
  async upcoming(limit: number, from?: string) {
    const rows = await this.prisma.newsEvent.findMany({
      where: { eventDate: { gte: from ? new Date(from) : today() } },
      orderBy: [{ eventDate: 'asc' }, { eventTime: 'asc' }, { id: 'asc' }],
      take: limit,
    });
    return rows.map(toEventDto);
  }

  async create(
    input: { title: string; date: string; time?: string | null; location?: string | null },
    actorId: string,
    ip?: string,
  ) {
    const created = await this.prisma.newsEvent.create({
      data: {
        title: input.title,
        eventDate: new Date(input.date),
        eventTime: input.time ?? null,
        location: input.location ?? null,
        createdById: actorId,
      },
    });
    await this.audit.record({
      action: 'news.event_created',
      userId: actorId,
      ipAddress: ip,
      objectType: 'event',
      objectId: created.id,
      details: { date: input.date },
    });
    return toEventDto(created);
  }

  async update(
    id: string,
    input: { title?: string; date?: string; time?: string | null; location?: string | null },
    actorId: string,
    ip?: string,
  ) {
    if (!(await this.prisma.newsEvent.findUnique({ where: { id } })))
      throw new NotFoundException('Événement inconnu.');
    const updated = await this.prisma.newsEvent.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.date !== undefined ? { eventDate: new Date(input.date) } : {}),
        ...(input.time !== undefined ? { eventTime: input.time } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
      },
    });
    await this.audit.record({
      action: 'news.event_updated',
      userId: actorId,
      ipAddress: ip,
      objectType: 'event',
      objectId: id,
      details: { fields: Object.keys(input) },
    });
    return toEventDto(updated);
  }

  async remove(id: string, actorId: string, ip?: string) {
    if (!(await this.prisma.newsEvent.findUnique({ where: { id } })))
      throw new NotFoundException('Événement inconnu.');
    await this.prisma.newsEvent.delete({ where: { id } });
    await this.audit.record({
      action: 'news.event_deleted',
      userId: actorId,
      ipAddress: ip,
      objectType: 'event',
      objectId: id,
    });
  }
}
