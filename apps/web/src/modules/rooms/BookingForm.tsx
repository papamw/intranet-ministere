import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ApiError, api } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { SelectField, TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import { hhmm, instant, slots, today } from './time';
import type { Availability, Booking, Room } from './types';

const t = fr.rooms;

/** Réservation (SAL-03) et modification de la sienne (SAL-04). Le serveur reste l'arbitre des chevauchements. */
export function BookingForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const rooms = useApi<{ items: Room[] }>('/rooms');
  const mine = useApi<{ items: Booking[] }>(id ? '/rooms/bookings/mine' : null);
  const rules = useApi<Availability>(`/rooms/availability?date=${today()}`);

  const [roomId, setRoomId] = useState(params.get('room') ?? '');
  const [date, setDate] = useState(params.get('date') ?? today());
  const [start, setStart] = useState(params.get('start') ?? '09:00');
  const [end, setEnd] = useState('');
  const [title, setTitle] = useState('');
  const [attendees, setAttendees] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const editing = id
    ? mine.state.status === 'ready' && mine.state.data.items.find((b) => b.id === id)
    : null;
  useEffect(() => {
    if (!editing) return;
    setRoomId(editing.roomId);
    setDate(editing.startsAt.slice(0, 10));
    setStart(hhmm(editing.startsAt));
    setEnd(hhmm(editing.endsAt));
    setTitle(editing.title);
    setAttendees(String(editing.attendees));
  }, [editing]);

  const open = rules.state.status === 'ready' ? rules.state.data.openHour : 8;
  const close = rules.state.status === 'ready' ? rules.state.data.closeHour : 18;
  const starts = slots(open, close, 30);
  const ends = slots(open, close, 30, true).filter((x) => x > start);
  // Fin par défaut : une heure après le début, sinon le premier créneau possible.
  useEffect(() => {
    if (!end || end <= start) setEnd(ends.find((x) => x >= addHour(start)) ?? ends[0] ?? '');
  }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  const roomList =
    rooms.state.status === 'ready' ? rooms.state.data.items.filter((r) => r.active) : [];
  useEffect(() => {
    if (!roomId && roomList[0]) setRoomId(roomList[0].id);
  }, [roomList.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    const room = roomList.find((r) => r.id === roomId);
    const n = Number(attendees);
    if (title.trim().length < 3) found.title = t.form.required;
    if (!Number.isInteger(n) || n < 1) found.attendees = t.form.attendeesInvalid;
    else if (room && n > room.capacity) found.attendees = t.form.roomFull(room.capacity);
    if (!end || end <= start) found.end = t.form.endAfterStart;
    setFieldErrors(found);
    setError('');
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const body = {
        title,
        startsAt: instant(date, start),
        endsAt: instant(date, end),
        attendees: n,
      };
      if (id) await api.patch(`/rooms/bookings/${id}`, body);
      else await api.post('/rooms/bookings', { roomId, ...body });
      navigate('/salles/mes-reservations', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        const next: Record<string, string> = {};
        for (const f of err.fieldErrors) next[f.field] = f.message;
        setFieldErrors(next);
        if (!Object.keys(next).length) setError(err.status === 409 ? t.form.conflict : err.message);
      } else setError(fr.errors.generic);
      setBusy(false);
    }
  }

  return (
    <div className={ui.stack}>
      <Head title={id ? t.form.editTitle : t.form.title} subtitle={t.subtitle} />
      <Loadable state={rooms.state} reload={rooms.reload}>
        {() => (
          <form
            className={ui.card}
            onSubmit={submit}
            noValidate
            aria-label={id ? t.form.editTitle : t.form.title}
          >
            <SelectField
              label={t.form.room}
              value={roomId}
              onChange={setRoomId}
              options={roomList.map((r) => ({
                value: r.id,
                label: `${r.name} — ${r.building} (${t.availability.capacity(r.capacity)})`,
              }))}
            />
            <TextField label={t.form.date} type="date" value={date} onChange={setDate} required />
            <SelectField
              label={t.form.start}
              value={start}
              onChange={setStart}
              options={starts.map((x) => ({ value: x, label: x }))}
            />
            <SelectField
              label={t.form.end}
              value={end}
              onChange={setEnd}
              error={fieldErrors.end}
              options={ends.map((x) => ({ value: x, label: x }))}
            />
            <TextField
              label={t.form.subject}
              value={title}
              onChange={setTitle}
              error={fieldErrors.title}
              required
            />
            <TextField
              label={t.form.attendees}
              type="number"
              value={attendees}
              onChange={setAttendees}
              error={fieldErrors.attendees}
              required
            />
            {error && (
              <p role="alert" className={ui.alert}>
                {error}
              </p>
            )}
            <div>
              <button type="submit" className={ui.btn} disabled={busy}>
                {id ? t.form.save : t.form.submit}
              </button>
            </div>
          </form>
        )}
      </Loadable>
    </div>
  );
}

const addHour = (hm: string) => {
  const [h, m] = hm.split(':').map(Number);
  return `${String((h! + 1) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};
