export type Equipment = 'projector' | 'videoconference' | 'whiteboard' | 'phone';

export interface Room {
  id: string;
  name: string;
  building: string;
  floor: string;
  capacity: number;
  equipment: Equipment[];
  active: boolean;
}

export interface Busy {
  startsAt: string;
  endsAt: string;
  mine: boolean;
  /** Présents seulement pour le demandeur et les gestionnaires. */
  id?: string;
  title?: string;
  requester?: string | null;
}

export interface Availability {
  date: string;
  openHour: number;
  closeHour: number;
  maxHours: number;
  slotMinutes: number;
  rooms: (Room & { busy: Busy[] })[];
}

export interface Booking {
  id: string;
  roomId: string;
  room?: { id: string; name: string; building: string };
  title: string;
  startsAt: string;
  endsAt: string;
  attendees: number;
  status: 'confirmed' | 'cancelled';
  cancelReason?: string | null;
}
