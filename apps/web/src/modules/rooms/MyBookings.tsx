import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, api } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './rooms.module.css';
import { frDate, hhmm } from './time';
import type { Booking } from './types';

const t = fr.rooms;

/** « Mes réservations » : à venir et passées des 30 derniers jours, annulées comprises. */
export function MyBookings() {
  const { state, reload } = useApi<{ items: Booking[] }>('/rooms/bookings/mine');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function cancel(id: string) {
    try {
      await api.post(`/rooms/bookings/${id}/cancel`, {});
      setConfirming(null);
      setError('');
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }

  return (
    <div className={ui.stack}>
      <Head title={t.mine.title} />
      {error && (
        <p role="alert" className={ui.alert}>
          {error}
        </p>
      )}
      <Loadable state={state} reload={reload}>
        {({ items }) =>
          items.length === 0 ? (
            <p className={ui.muted}>{t.mine.empty}</p>
          ) : (
            <ul className={s.list}>
              {items.map((b) => {
                const future = new Date(b.endsAt).getTime() > Date.now();
                return (
                  <li key={b.id}>
                    <article
                      className={`${ui.card} ${b.status === 'cancelled' ? s.cancelled : ''}`}
                      aria-label={b.title}
                    >
                      <h2 className={ui.cardTitle}>{b.title}</h2>
                      <p>
                        {b.room?.name} — {frDate(b.startsAt)} · {hhmm(b.startsAt)} à{' '}
                        {hhmm(b.endsAt)} · {t.mine.participants(b.attendees)}
                      </p>
                      <p>
                        <span className={ui.pill}>
                          {b.status === 'cancelled' ? t.mine.cancelled : t.mine.confirmed}
                        </span>{' '}
                        {b.cancelReason && t.mine.reason(b.cancelReason)}
                      </p>
                      {b.status === 'confirmed' && future && (
                        <div className={ui.row}>
                          <Link className={ui.btnSecondary} to={`/salles/modifier/${b.id}`}>
                            {t.mine.edit}
                          </Link>
                          {confirming === b.id ? (
                            <>
                              <button type="button" className={ui.btn} onClick={() => cancel(b.id)}>
                                {t.mine.confirmCancel}
                              </button>
                              <button
                                type="button"
                                className={ui.btnSecondary}
                                onClick={() => setConfirming(null)}
                              >
                                {t.mine.keep}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className={ui.btnSecondary}
                              onClick={() => setConfirming(b.id)}
                            >
                              {t.mine.cancel}
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  </li>
                );
              })}
            </ul>
          )
        }
      </Loadable>
    </div>
  );
}
