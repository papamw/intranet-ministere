import { useState, type FormEvent } from 'react';
import { ApiError, api } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './statistics.module.css';
import type { Person } from './types';

const t = fr.statistics.managers;

const nameOf = (p: Person) => `${p.firstName} ${p.lastName}`;
const detailsOf = (p: Person) => [p.employeeNumber, p.department].filter(Boolean).join(' · ');

/** Responsables des statistiques : l'administrateur désigne nommément les agents qui publient. */
export function Managers() {
  const managers = useApi<{ items: Person[] }>('/statistics/managers');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const found = useApi<{ items: Person[] }>(
    q ? `/statistics/candidates?${new URLSearchParams({ q })}` : null,
  );
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function run(action: () => Promise<unknown>, done: string) {
    setError('');
    try {
      await action();
      setMessage(done);
      managers.reload();
      if (q) found.reload();
    } catch (e) {
      setMessage('');
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    }
  }

  function search(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (value.length < 2) {
      setError(t.tooShort);
      return;
    }
    setError('');
    setQ(value);
  }

  const row = (p: Person, label: string, action: () => void) => (
    <li key={p.id} className={s.person}>
      <span>
        <span className={s.itemTitle}>{nameOf(p)}</span>{' '}
        <span className={ui.muted}>{detailsOf(p)}</span>
      </span>
      <button
        type="button"
        className={ui.btnSecondary}
        aria-label={`${label} : ${nameOf(p)}`}
        onClick={action}
      >
        {label}
      </button>
    </li>
  );

  return (
    <>
      <Head title={t.title} subtitle={t.subtitle} />
      <div role="status">{message}</div>
      <div role="alert">{error && <p className={ui.alert}>{error}</p>}</div>

      <section className={ui.card} aria-labelledby="stat-managers-title">
        <h2 id="stat-managers-title" className={ui.cardTitle}>
          {t.current}
        </h2>
        <Loadable state={managers.state} reload={managers.reload}>
          {(data) =>
            data.items.length === 0 ? (
              <p className={ui.muted}>{t.none}</p>
            ) : (
              <ul className={s.links}>
                {data.items.map((p) =>
                  row(
                    p,
                    t.remove,
                    () =>
                      void run(
                        () => api.delete(`/statistics/managers/${p.id}`),
                        t.removed(nameOf(p)),
                      ),
                  ),
                )}
              </ul>
            )
          }
        </Loadable>
      </section>

      <section className={ui.card} aria-labelledby="stat-add-title">
        <h2 id="stat-add-title" className={ui.cardTitle}>
          {t.add}
        </h2>
        <form className={s.searchRow} onSubmit={search} role="search" aria-label={t.add}>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="stat-agent">
              {t.search}
            </label>
            <input
              id="stat-agent"
              className={ui.input}
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <button type="submit" className={ui.btn}>
            {t.searchButton}
          </button>
        </form>
        {q && (
          <Loadable state={found.state} reload={found.reload}>
            {(data) =>
              data.items.length === 0 ? (
                <p className={ui.muted}>{t.noMatch}</p>
              ) : (
                <ul className={s.links}>
                  {data.items.map((p) =>
                    row(
                      p,
                      t.designate,
                      () =>
                        void run(
                          () => api.post('/statistics/managers', { userId: p.id }),
                          t.added(nameOf(p)),
                        ),
                    ),
                  )}
                </ul>
              )
            }
          </Loadable>
        )}
      </section>
    </>
  );
}
