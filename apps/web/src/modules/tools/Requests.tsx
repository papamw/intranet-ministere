import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { useCan } from '../../core/auth/AuthContext';
import { formatDate } from '../../core/format';
import { SelectField, TextField } from '../../core/ui/Form';
import { Pagination } from '../../core/ui/Pagination';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head, Loadable } from './common';
import s from './tools.module.css';
import type { RequestPage, RequestStatus, ToolRequest } from './types';

const t = fr.tools.requests;
const STATUSES: RequestStatus[] = ['received', 'studying', 'accepted', 'refused'];
const statusOptions = STATUSES.map((value) => ({ value, label: t.status[value] }));

/** « Faire une demande » (EF-45) : l'agent propose un logiciel et suit la réponse ; la DSSI répond. */
export function Requests() {
  const manage = useCan('tools.manage');
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  const query = new URLSearchParams({ page: String(page) });
  if (filter) query.set('status', filter);
  const list = useApi<RequestPage>(`/tools/requests?${query}`);

  return (
    <div className={s.page}>
      <Head title={t.title} subtitle={manage ? t.subtitleAll : t.subtitleMine} />
      {!manage && <NewRequest onSent={list.reload} />}
      {manage && (
        <div className={s.formCard}>
          <SelectField
            label={t.filter}
            value={filter}
            onChange={(v) => {
              setFilter(v);
              setPage(1);
            }}
            options={[{ value: '', label: fr.tools.all }, ...statusOptions]}
          />
        </div>
      )}
      <Loadable state={list.state} reload={list.reload}>
        {(data) =>
          data.items.length === 0 ? (
            <p className={ui.muted}>{t.none}</p>
          ) : (
            <>
              <ul className={s.list}>
                {data.items.map((r) => (
                  <li key={r.id}>
                    <RequestItem request={r} manage={manage} onChanged={list.reload} />
                  </li>
                ))}
              </ul>
              <Pagination
                page={data.page}
                pageSize={data.pageSize}
                total={data.total}
                onChange={setPage}
              />
            </>
          )
        }
      </Loadable>
    </div>
  );
}

function NewRequest({ onSent }: { onSent(): void }) {
  const [title, setTitle] = useState('');
  const [justification, setJustification] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setDone(false);
    try {
      await api.post('/tools/requests', { title, justification });
      setTitle('');
      setJustification('');
      setDone(true);
      onSent();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={s.formCard} onSubmit={submit} aria-labelledby="tools-new-request">
      <h2 id="tools-new-request" className={s.sectionTitle}>
        {t.newTitle}
      </h2>
      <TextField label={t.titleField} value={title} onChange={setTitle} required />
      <div className={ui.field}>
        <label className={ui.label} htmlFor="tools-justification">
          {t.justification}
        </label>
        <textarea
          id="tools-justification"
          className={ui.input}
          rows={4}
          value={justification}
          required
          aria-describedby="tools-justification-hint"
          onChange={(e) => setJustification(e.target.value)}
        />
        <span id="tools-justification-hint" className={ui.hint}>
          {t.justificationHint}
        </span>
      </div>
      {error && (
        <p role="alert" className={ui.alert}>
          {error}
        </p>
      )}
      {done && (
        <p role="status" className={ui.success}>
          {t.sent}
        </p>
      )}
      <div>
        <button type="submit" className={ui.btn} disabled={busy}>
          {t.send}
        </button>
      </div>
    </form>
  );
}

function RequestItem({
  request,
  manage,
  onChanged,
}: {
  request: ToolRequest;
  manage: boolean;
  onChanged(): void;
}) {
  const [status, setStatus] = useState<string>(request.status);
  const [response, setResponse] = useState(request.response ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function answer(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.patch(`/tools/requests/${request.id}`, {
        status,
        ...(response.trim() ? { response: response.trim() } : {}),
      });
      setMessage(t.answered);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className={s.item} aria-label={request.title}>
      <div className={s.itemHead}>
        <h2 className={s.itemTitle}>{request.title}</h2>
        <span className={s.status}>{t.status[request.status]}</span>
      </div>
      <span className={ui.muted}>
        {request.requester ? `${t.by(request.requester)} · ` : ''}
        {formatDate(request.createdAt)}
      </span>
      <p>{request.justification}</p>
      {!manage && request.response && <p className={s.response}>{request.response}</p>}
      {manage && (
        <form className={ui.stack} onSubmit={answer}>
          <SelectField
            label={t.statusLabel}
            value={status}
            onChange={setStatus}
            options={statusOptions}
          />
          <div className={ui.field}>
            <label className={ui.label} htmlFor={`resp-${request.id}`}>
              {t.response}
            </label>
            <textarea
              id={`resp-${request.id}`}
              className={ui.input}
              rows={3}
              value={response}
              onChange={(e) => setResponse(e.target.value)}
            />
          </div>
          {error && (
            <p role="alert" className={ui.alert}>
              {error}
            </p>
          )}
          {message && (
            <p role="status" className={ui.success}>
              {message}
            </p>
          )}
          <div>
            <button type="submit" className={ui.btnSecondary} disabled={busy}>
              {t.answer}
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
