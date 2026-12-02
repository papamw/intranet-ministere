import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError, api } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import { frDate } from './time';
import type { Enrollees } from './types';

const t = fr.training.enrollees;

/** Inscrits d'une session, présence (FOR-04) et export CSV. Réservé au responsable. */
export function EnrolleesPage() {
  const { id } = useParams();
  const { state, reload } = useApi<Enrollees>('/training/sessions/' + id + '/enrollments');
  const [marks, setMarks] = useState<Record<string, 'present' | 'absent'>>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function save() {
    setError('');
    setMessage('');
    const entries = Object.entries(marks).map(([userId, status]) => ({ userId, status }));
    if (entries.length === 0) return;
    try {
      await api.put('/training/sessions/' + id + '/attendance', { entries });
      setMarks({});
      setMessage(t.saved);
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }

  return (
    <Loadable state={state} reload={reload}>
      {(data) => (
        <div className={ui.stack}>
          <Head
            title={t.title}
            subtitle={t.session(data.session.course, frDate(data.session.startsAt))}
          />
          <p>
            <Link to="/formations">{fr.training.course.back}</Link>
            {' · '}
            <a href={'/api/training/sessions/' + data.session.id + '/export'}>{t.export}</a>
          </p>
          {data.items.length === 0 ? (
            <p className={ui.muted}>{t.empty}</p>
          ) : (
            <div className={ui.tableWrap}>
              <table className={ui.table}>
                <caption className={ui.vh}>
                  {t.session(data.session.course, frDate(data.session.startsAt))}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t.name}</th>
                    <th scope="col">{t.department}</th>
                    <th scope="col">{t.email}</th>
                    <th scope="col">{t.status}</th>
                    <th scope="col">{t.attendance}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((i) => {
                    const name = i.firstName + ' ' + i.lastName;
                    const current =
                      marks[i.userId] ??
                      (i.status === 'present' || i.status === 'absent' ? i.status : '');
                    return (
                      <tr key={i.userId}>
                        <th scope="row">{name}</th>
                        <td>{i.department ?? '—'}</td>
                        <td>{i.email}</td>
                        <td>{t[i.status]}</td>
                        <td>
                          {i.status === 'waitlist' ? (
                            '—'
                          ) : (
                            <select
                              className={ui.input}
                              aria-label={t.markFor(name)}
                              disabled={!data.session.started}
                              value={current}
                              onChange={(e) =>
                                setMarks({
                                  ...marks,
                                  [i.userId]: e.target.value as 'present' | 'absent',
                                })
                              }
                            >
                              <option value="" disabled>
                                —
                              </option>
                              <option value="present">{t.present}</option>
                              <option value="absent">{t.absent}</option>
                            </select>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {!data.session.started && <p className={ui.muted}>{t.notStarted}</p>}
          {error && (
            <p role="alert" className={ui.alert}>
              {error}
            </p>
          )}
          {message && <p role="status">{message}</p>}
          {data.session.started && data.items.length > 0 && (
            <div>
              <button
                type="button"
                className={ui.btn}
                onClick={save}
                disabled={Object.keys(marks).length === 0}
              >
                {t.saveAttendance}
              </button>
            </div>
          )}
        </div>
      )}
    </Loadable>
  );
}
