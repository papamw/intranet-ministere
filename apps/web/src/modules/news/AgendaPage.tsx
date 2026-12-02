import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { formatDate } from '../../core/format';
import { TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import type { AgendaEvent } from './types';

const t = fr.news.agenda;

function EventForm({
  event,
  onDone,
  onCancel,
}: {
  event?: AgendaEvent;
  onDone(message: string): void;
  onCancel(): void;
}) {
  const [title, setTitle] = useState(event?.title ?? '');
  const [date, setDate] = useState(event?.date ?? '');
  const [time, setTime] = useState(event?.time ?? '');
  const [location, setLocation] = useState(event?.location ?? '');
  const [errors, setErrors] = useState<
    Partial<Record<'title' | 'date' | 'time' | 'location' | 'form', string>>
  >({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: typeof errors = {};
    if (title.trim().length < 2) found.title = fr.news.editor.required;
    if (!date) found.date = fr.news.editor.required;
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const body = {
        title: title.trim(),
        date,
        time: time || null,
        location: location.trim() || null,
      };
      if (event) await api.patch(`/news/events/${event.id}`, body);
      else await api.post('/news/events', body);
      onDone(t.saved);
    } catch (err) {
      if (err instanceof ApiError) {
        const next: typeof errors = {};
        for (const f of err.fieldErrors) next[f.field as keyof typeof errors] = f.message;
        if (!Object.keys(next).length) next.form = err.message;
        setErrors(next);
      } else setErrors({ form: fr.errors.generic });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={ui.card} onSubmit={submit} noValidate aria-label={event ? t.edit : t.add}>
      <h2 className={ui.cardTitle}>{event ? t.edit : t.add}</h2>
      <div role="alert">{errors.form && <p className={ui.alert}>{errors.form}</p>}</div>
      <div className={ui.grid}>
        <TextField label={t.eventTitle} value={title} onChange={setTitle} error={errors.title} />
        <TextField label={t.date} type="date" value={date} onChange={setDate} error={errors.date} />
        <TextField label={t.time} type="time" value={time} onChange={setTime} error={errors.time} />
        <TextField
          label={t.location}
          value={location}
          onChange={setLocation}
          error={errors.location}
        />
      </div>
      <div className={ui.row}>
        <button type="submit" className={ui.btn} disabled={busy}>
          {t.save}
        </button>
        <button type="button" className={ui.btnSecondary} onClick={onCancel}>
          {fr.news.actions.cancel}
        </button>
      </div>
    </form>
  );
}

/** Saisie de l'agenda de l'accueil par les éditeurs (EF-13). */
export function AgendaPage() {
  const events = useApi<{ items: AgendaEvent[] }>('/news/events?limit=100');
  const [panel, setPanel] = useState<
    { mode: 'create' } | { mode: 'edit'; event: AgendaEvent } | null
  >(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  async function remove(id: string) {
    try {
      await api.delete(`/news/events/${id}`);
      setConfirm(null);
      setMessage(t.deleted);
      events.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    }
  }

  return (
    <>
      <Head title={t.title} subtitle={t.subtitle}>
        <button type="button" className={ui.btn} onClick={() => setPanel({ mode: 'create' })}>
          {t.add}
        </button>
      </Head>
      <div role="status">{message && <p className={ui.success}>{message}</p>}</div>
      <div role="alert">{error && <p className={ui.alert}>{error}</p>}</div>
      {panel && (
        <EventForm
          key={panel.mode === 'edit' ? panel.event.id : 'create'}
          event={panel.mode === 'edit' ? panel.event : undefined}
          onCancel={() => setPanel(null)}
          onDone={(m) => {
            setMessage(m);
            setPanel(null);
            events.reload();
          }}
        />
      )}
      <Loadable state={events.state} reload={events.reload}>
        {({ items }) => (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <caption>{t.table}</caption>
              <thead>
                <tr>
                  <th scope="col">{t.date}</th>
                  <th scope="col">{t.time}</th>
                  <th scope="col">{t.eventTitle}</th>
                  <th scope="col">{t.location}</th>
                  <th scope="col">{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((e) => (
                  <tr key={e.id}>
                    <td className={ui.nowrap}>{formatDate(e.date)}</td>
                    <td className={ui.nowrap}>{e.time ?? fr.admin.common.none}</td>
                    <td>{e.title}</td>
                    <td>{e.location ?? fr.admin.common.none}</td>
                    <td>
                      <div className={ui.row}>
                        <button
                          type="button"
                          className={ui.btnSecondary}
                          aria-label={`${t.edit} : ${e.title}`}
                          onClick={() => setPanel({ mode: 'edit', event: e })}
                        >
                          {t.edit}
                        </button>
                        {confirm === e.id ? (
                          <>
                            <button
                              type="button"
                              className={ui.btn}
                              onClick={() => void remove(e.id)}
                            >
                              {t.confirmDelete}
                            </button>
                            <button
                              type="button"
                              className={ui.btnSecondary}
                              onClick={() => setConfirm(null)}
                            >
                              {fr.news.actions.cancel}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className={ui.btnSecondary}
                            aria-label={`${t.delete} : ${e.title}`}
                            onClick={() => setConfirm(e.id)}
                          >
                            {t.delete}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {items.length === 0 && <p className={ui.empty}>{t.empty}</p>}
          </div>
        )}
      </Loadable>
    </>
  );
}
