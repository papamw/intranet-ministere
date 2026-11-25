import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { useCan } from '../../core/auth/AuthContext';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './rooms.module.css';
import { addDays, frDate, hhmm, slots, today } from './time';
import type { Availability as Data, Busy } from './types';

const t = fr.rooms;

/** Disponibilités d'une journée (SAL-02). Le sens ne repose jamais sur la couleur seule : « Libre » / « Occupée » en texte. */
export function Availability() {
  const [date, setDate] = useState(today());
  const canManage = useCan('rooms.manage');
  const canBook = useCan('rooms.book');
  const { state, reload } = useApi<Data>(`/rooms/availability?date=${date}`);
  const [cancelling, setCancelling] = useState<{ id: string; label: string } | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  async function confirmCancel(e: FormEvent) {
    e.preventDefault();
    if (!cancelling) return;
    if (reason.trim().length < 3) return setError(t.manage.reasonRequired);
    try {
      await api.post(`/rooms/bookings/${cancelling.id}/cancel`, { reason });
      setCancelling(null);
      setReason('');
      setError('');
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }

  return (
    <div className={ui.stack}>
      <Head title={t.title} subtitle={t.subtitle} />
      <div className={s.dayBar}>
        <button
          type="button"
          className={ui.btnSecondary}
          onClick={() => setDate(addDays(date, -1))}
        >
          {t.availability.previous}
        </button>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="rooms-date">
            {t.availability.date}
          </label>
          <input
            id="rooms-date"
            className={ui.input}
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </div>
        <button type="button" className={ui.btnSecondary} onClick={() => setDate(addDays(date, 1))}>
          {t.availability.next}
        </button>
        <button type="button" className={ui.btnSecondary} onClick={() => setDate(today())}>
          {t.availability.today}
        </button>
      </div>
      <Loadable state={state} reload={reload}>
        {(data) => {
          if (data.rooms.length === 0) return <p className={ui.muted}>{t.availability.noRooms}</p>;
          const times = slots(data.openHour, data.closeHour, data.slotMinutes);
          const busyAt = (busy: Busy[], time: string) =>
            busy.find(
              (b) =>
                hhmm(b.startsAt) <= time &&
                time < hhmm(b.endsAt) &&
                b.startsAt.slice(0, 10) === data.date,
            );
          return (
            <>
              <p className={ui.muted}>
                {t.availability.hours(data.openHour, data.closeHour, data.maxHours)}
              </p>
              <div className={ui.tableWrap}>
                <table className={`${ui.table} ${s.grid}`}>
                  <caption className={ui.vh}>{t.availability.caption(frDate(data.date))}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t.availability.time}</th>
                      {data.rooms.map((r) => (
                        <th scope="col" key={r.id}>
                          {r.name}
                          <br />
                          <span className={ui.muted}>
                            {r.building} · {t.availability.capacity(r.capacity)}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {times.map((time) => (
                      <tr key={time}>
                        <th scope="row">{time}</th>
                        {data.rooms.map((r) => {
                          const b = busyAt(r.busy, time);
                          if (!b) {
                            return (
                              <td key={r.id}>
                                {canBook ? (
                                  <Link
                                    className={s.free}
                                    aria-label={t.availability.book(r.name, time)}
                                    to={`/salles/reserver?room=${r.id}&date=${data.date}&start=${time}`}
                                  >
                                    {t.availability.free}
                                  </Link>
                                ) : (
                                  <span className={s.free}>{t.availability.free}</span>
                                )}
                              </td>
                            );
                          }
                          const first = hhmm(b.startsAt) === time;
                          return (
                            <td key={r.id} className={b.mine ? s.mine : s.busy}>
                              {b.mine ? t.availability.mine : t.availability.busy}
                              {b.title && first && <> — {b.title}</>}
                              {b.requester && first && !b.mine && <> ({b.requester})</>}
                              {canManage && first && b.id && (
                                <>
                                  {' '}
                                  <button
                                    type="button"
                                    className={ui.btnSecondary}
                                    aria-label={t.availability.cancelAs(r.name, time)}
                                    onClick={() =>
                                      setCancelling({ id: b.id!, label: `${r.name} ${time}` })
                                    }
                                  >
                                    {t.availability.cancelLabel}
                                  </button>
                                </>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          );
        }}
      </Loadable>
      {cancelling && (
        <form className={ui.card} onSubmit={confirmCancel} noValidate aria-label={cancelling.label}>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="rooms-reason">
              {t.manage.reasonLabel}
            </label>
            <input
              id="rooms-reason"
              className={ui.input}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'rooms-reason-error' : undefined}
            />
            {error && (
              <span id="rooms-reason-error" role="alert" className={ui.fieldError}>
                {error}
              </span>
            )}
          </div>
          <div className={ui.row}>
            <button type="submit" className={ui.btn}>
              {t.manage.confirmCancel}
            </button>
            <button type="button" className={ui.btnSecondary} onClick={() => setCancelling(null)}>
              {t.mine.keep}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
