import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError, api } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { useProfile } from '../../core/auth/AuthContext';
import { formatDateTime, formatSize } from '../../core/format';
import { Checkbox } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './support.module.css';
import type { Person, Status, TicketDetail } from './types';

const t = fr.support;
const d = t.detail;
const STATUSES: Status[] = ['new', 'in_progress', 'waiting_requester', 'resolved', 'closed'];
const fullName = (p: Person | null) => (p ? `${p.firstName} ${p.lastName}` : t.labels.nobody);

/** Une demande : description, pièces jointes, échanges et, pour un technicien, le traitement. */
export function TicketDetailPage() {
  const { id = '' } = useParams();
  const ticket = useApi<TicketDetail>(`/support/tickets/${id}`);
  return (
    <Loadable state={ticket.state} reload={ticket.reload}>
      {(data) => <Ticket data={data} reload={ticket.reload} />}
    </Loadable>
  );
}

function Ticket({ data, reload }: { data: TicketDetail; reload(): void }) {
  const profile = useProfile();
  const isRequester = data.requester?.id === profile.id;
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function run<T>(action: () => Promise<T>, done: string) {
    setError('');
    try {
      await action();
      setMessage(done);
      reload();
    } catch (e) {
      setMessage('');
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    }
  }

  return (
    <>
      <Head title={`${data.reference} — ${data.title}`}>
        <Link to="/support" className={ui.btnSecondary}>
          {d.back}
        </Link>
      </Head>
      <div role="status">{message}</div>
      <div role="alert">{error && <p className={ui.alert}>{error}</p>}</div>

      <section className={ui.card} aria-label={t.title}>
        <dl className={s.meta}>
          <div>
            <dt>{t.labels.status}</dt>
            <dd>{t.status[data.status]}</dd>
          </div>
          <div>
            <dt>{t.labels.category}</dt>
            <dd>{t.category[data.category]}</dd>
          </div>
          <div>
            <dt>{t.labels.urgency}</dt>
            <dd>{t.urgency[data.urgency]}</dd>
          </div>
          <div>
            <dt>{t.labels.requester}</dt>
            <dd>{fullName(data.requester)}</dd>
          </div>
          <div>
            <dt>{t.labels.assignee}</dt>
            <dd>{fullName(data.assignee)}</dd>
          </div>
          <div>
            <dt>{t.labels.createdAt}</dt>
            <dd>{formatDateTime(data.createdAt)}</dd>
          </div>
        </dl>
        <h2 className={ui.cardTitle}>{d.description}</h2>
        <p className={s.description}>{data.description}</p>
        {isRequester && data.abilities.close && (
          <div>
            <button
              type="button"
              className={ui.btnSecondary}
              onClick={() =>
                void run(
                  () => api.post(`/support/tickets/${data.id}/status`, { status: 'closed' }),
                  d.closed,
                )
              }
            >
              {d.close}
            </button>
          </div>
        )}
      </section>

      <Attachments data={data} reload={reload} />

      <section className={ui.card} aria-labelledby="support-thread">
        <h2 id="support-thread" className={ui.cardTitle}>
          {d.thread}
        </h2>
        {data.messages.length === 0 ? (
          <p className={ui.muted}>{d.noMessages}</p>
        ) : (
          <ul className={s.thread}>
            {data.messages.map((m) => (
              <li key={m.id} className={`${s.message} ${m.internal ? s.messageInternal : ''}`}>
                <div className={s.messageHead}>
                  <strong>{fullName(m.author)}</strong>
                  <span>{formatDateTime(m.createdAt)}</span>
                  {m.internal && <span className={ui.pill}>{d.internal}</span>}
                </div>
                <p className={s.messageBody}>{m.body}</p>
              </li>
            ))}
          </ul>
        )}
        {data.abilities.reply && (
          <ReplyForm
            data={data}
            onSent={() => {
              setMessage(d.sent);
              setError('');
              reload();
            }}
          />
        )}
      </section>

      {data.abilities.manage && <Treatment data={data} run={run} />}
    </>
  );
}

function ReplyForm({ data, onSent }: { data: TicketDetail; onSent(): void }) {
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/support/tickets/${data.id}/messages`, { body, internal });
      setBody('');
      setInternal(false);
      onSent();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} className={ui.stack} aria-label={d.reply}>
      <div className={ui.field}>
        <label className={ui.label} htmlFor="support-reply">
          {d.replyLabel}
        </label>
        <textarea
          id="support-reply"
          className={ui.input}
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        {data.status === 'closed' && <span className={ui.hint}>{d.reopenHint}</span>}
      </div>
      {data.abilities.manage && (
        <Checkbox label={d.internalNote} checked={internal} onChange={setInternal} />
      )}
      {error && (
        <p role="alert" className={ui.alert}>
          {error}
        </p>
      )}
      <div>
        <button type="submit" className={ui.btn} disabled={busy || !body.trim()}>
          {d.reply}
        </button>
      </div>
    </form>
  );
}

function Attachments({ data, reload }: { data: TicketDetail; reload(): void }) {
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function add(file: File) {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const form = new FormData();
      form.append('file', file);
      await api.upload(`/support/tickets/${data.id}/attachments`, form);
      setInfo(d.uploaded(file.name));
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={ui.card} aria-labelledby="support-files-title">
      <h2 id="support-files-title" className={ui.cardTitle}>
        {d.attachments}
      </h2>
      {data.attachments.length === 0 ? (
        <p className={ui.muted}>{d.noAttachments}</p>
      ) : (
        <ul className={s.files}>
          {data.attachments.map((a) => (
            <li key={a.id}>
              {a.scanStatus === 'clean' ? (
                <a href={`/api/support/tickets/${data.id}/attachments/${a.id}`}>{a.name}</a>
              ) : (
                <span>{a.name}</span>
              )}{' '}
              <span className={ui.muted}>
                ({formatSize(a.size)}) — {d.scan[a.scanStatus]}
              </span>
            </li>
          ))}
        </ul>
      )}
      {data.status !== 'closed' && (
        <div className={ui.field}>
          <label className={ui.label} htmlFor="support-add-file">
            {d.addAttachment}
          </label>
          <input
            id="support-add-file"
            type="file"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void add(f);
            }}
          />
        </div>
      )}
      <div role="status">{info}</div>
      <div role="alert">{error && <p className={ui.alert}>{error}</p>}</div>
    </section>
  );
}

function Treatment({
  data,
  run,
}: {
  data: TicketDetail;
  run<T>(action: () => Promise<T>, done: string): Promise<void>;
}) {
  const profile = useProfile();
  const assignees = useApi<{ items: Person[] }>('/support/assignees');
  const [status, setStatus] = useState<Status>(data.status);
  const [assignee, setAssignee] = useState(data.assignee?.id ?? '');

  return (
    <section className={ui.card} aria-labelledby="support-treatment">
      <h2 id="support-treatment" className={ui.cardTitle}>
        {d.manage}
      </h2>
      <div className={ui.row}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="support-status">
            {d.statusLabel}
          </label>
          <select
            id="support-status"
            className={ui.input}
            value={status}
            onChange={(e) => setStatus(e.target.value as Status)}
          >
            {STATUSES.map((st) => (
              <option key={st} value={st}>
                {t.status[st]}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className={ui.btn}
          disabled={status === data.status}
          onClick={() =>
            void run(
              () => api.post(`/support/tickets/${data.id}/status`, { status }),
              d.statusChanged,
            )
          }
        >
          {d.statusApply}
        </button>
      </div>
      <div className={ui.row}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="support-assignee">
            {d.assignLabel}
          </label>
          <select
            id="support-assignee"
            className={ui.input}
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
          >
            <option value="">{t.labels.nobody}</option>
            {assignees.state.status === 'ready' &&
              assignees.state.data.items.map((p) => (
                <option key={p.id} value={p.id}>
                  {fullName(p)}
                </option>
              ))}
          </select>
        </div>
        <button
          type="button"
          className={ui.btn}
          disabled={assignee === (data.assignee?.id ?? '')}
          onClick={() =>
            void run(
              () =>
                api.post(`/support/tickets/${data.id}/assign`, { assigneeId: assignee || null }),
              d.assigned,
            )
          }
        >
          {d.assignApply}
        </button>
        {data.assignee?.id !== profile.id && (
          <button
            type="button"
            className={ui.btnSecondary}
            onClick={() => {
              setAssignee(profile.id);
              void run(
                () => api.post(`/support/tickets/${data.id}/assign`, { assigneeId: profile.id }),
                d.assigned,
              );
            }}
          >
            {d.assignMe}
          </button>
        )}
      </div>
    </section>
  );
}
