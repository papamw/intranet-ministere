import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, api } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { formatDate, formatSize } from '../../core/format';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './documentation.module.css';
import { Head } from './Head';
import { Loadable } from './Loadable';
import type { TextBrief, TextDetail } from './types';

const t = fr.documentation;
const d = t.detail;
const none = t.labels.none;

const statusClass = (st: TextDetail['status']) =>
  st === 'repealed' ? s.repealed : st === 'draft' ? s.draft : '';

export function TextDetailPage() {
  const { id = '' } = useParams();
  const text = useApi<TextDetail>(`/documentation/texts/${id}`);
  return (
    <Loadable state={text.state} reload={text.reload}>
      {(data) => <Detail data={data} reload={text.reload} />}
    </Loadable>
  );
}

function Related({ label, item }: { label: string; item: TextBrief }) {
  return (
    <li>
      {label} :{' '}
      <Link to={`/documentation/${item.id}`}>
        {item.reference ? `${item.reference} — ` : ''}
        {item.title}
      </Link>{' '}
      <span className={ui.muted}>({t.status[item.status]})</span>
    </li>
  );
}

function Detail({ data, reload }: { data: TextDetail; reload(): void }) {
  const navigate = useNavigate();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const manage = data.abilities.manage;

  async function run(action: () => Promise<unknown>, done: string) {
    setError('');
    setBusy(true);
    try {
      await action();
      setMessage(done);
      reload();
    } catch (e) {
      setMessage('');
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }
  const post = (action: string) => () => api.post(`/documentation/texts/${data.id}/${action}`);

  async function upload(file: File) {
    const form = new FormData();
    form.append('file', file);
    await run(
      () => api.upload(`/documentation/texts/${data.id}/file`, form),
      d.fileAdded(file.name),
    );
  }

  async function remove() {
    setError('');
    try {
      await api.delete(`/documentation/texts/${data.id}`);
      navigate('/documentation/brouillons', { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    }
  }

  return (
    <>
      <Head title={data.title}>
        <Link to="/documentation" className={ui.btnSecondary}>
          {d.back}
        </Link>
      </Head>
      <div role="status">{message}</div>
      <div role="alert">{error && <p className={ui.alert}>{error}</p>}</div>

      <section className={ui.card} aria-label={data.title}>
        <dl className={s.meta}>
          <div>
            <dt>{t.labels.kind}</dt>
            <dd>{t.kind[data.kind]}</dd>
          </div>
          <div>
            <dt>{t.labels.status}</dt>
            <dd>
              <span className={`${ui.pill} ${statusClass(data.status)}`}>
                {t.status[data.status]}
              </span>
            </dd>
          </div>
          <div>
            <dt>{t.labels.reference}</dt>
            <dd>{data.reference ?? none}</dd>
          </div>
          <div>
            <dt>{t.labels.signedOn}</dt>
            <dd>{data.signedOn ? formatDate(data.signedOn) : none}</dd>
          </div>
          <div>
            <dt>{t.labels.effectiveOn}</dt>
            <dd>{data.effectiveOn ? formatDate(data.effectiveOn) : none}</dd>
          </div>
          {manage && data.downloads !== undefined && (
            <div>
              <dt>{t.labels.downloads}</dt>
              <dd>{data.downloads}</dd>
            </div>
          )}
        </dl>
        <h2 className={ui.cardTitle}>{d.summary}</h2>
        <p className={s.summary}>{data.summary}</p>
      </section>

      <section className={ui.card} aria-labelledby="doc-file-title">
        <h2 id="doc-file-title" className={ui.cardTitle}>
          {d.file}
        </h2>
        {data.file ? (
          <p>
            {data.file.scanStatus && data.file.scanStatus !== 'clean' ? (
              <span>{data.file.name}</span>
            ) : (
              <a href={`/api/documentation/texts/${data.id}/file`}>
                {d.download} : {data.file.name}
              </a>
            )}{' '}
            <span className={ui.muted}>
              ({formatSize(data.file.size)}
              {data.file.scanStatus ? ` — ${d.scan[data.file.scanStatus]}` : ''})
            </span>
          </p>
        ) : (
          <p className={ui.muted}>{d.noFile}</p>
        )}
        {manage && (
          <div className={ui.field}>
            <label className={ui.label} htmlFor="doc-upload">
              {data.file ? d.replaceFile : d.addFile}
            </label>
            <input
              id="doc-upload"
              type="file"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void upload(f);
              }}
            />
          </div>
        )}
      </section>

      <section className={ui.card} aria-labelledby="doc-history-title">
        <h2 id="doc-history-title" className={ui.cardTitle}>
          {d.history}
        </h2>
        {!data.replaces && !data.replacedBy ? (
          <p className={ui.muted}>{d.noHistory}</p>
        ) : (
          <ul className={s.links}>
            {data.replaces && <Related label={d.replaces} item={data.replaces} />}
            {data.replacedBy && <Related label={d.replacedBy} item={data.replacedBy} />}
          </ul>
        )}
      </section>

      {manage && (
        <section className={ui.card} aria-labelledby="doc-manage-title">
          <h2 id="doc-manage-title" className={ui.cardTitle}>
            {d.manage}
          </h2>
          <div className={ui.row}>
            <Link className={ui.btnSecondary} to={`/documentation/${data.id}/modifier`}>
              {d.edit}
            </Link>
            {data.status === 'draft' && (
              <button
                type="button"
                className={ui.btn}
                disabled={busy}
                onClick={() => void run(post('publish'), d.published)}
              >
                {d.publish}
              </button>
            )}
            {data.status === 'in_force' && (
              <button
                type="button"
                className={ui.btnSecondary}
                disabled={busy}
                onClick={() => void run(post('repeal'), d.repealed)}
              >
                {d.repeal}
              </button>
            )}
            {data.status !== 'draft' && (
              <button
                type="button"
                className={ui.btnSecondary}
                disabled={busy}
                onClick={() => void run(post('unpublish'), d.unpublished)}
              >
                {d.unpublish}
              </button>
            )}
            {data.status === 'draft' &&
              (confirm ? (
                <button type="button" className={ui.btnSecondary} onClick={() => void remove()}>
                  {d.confirmRemove}
                </button>
              ) : (
                <button type="button" className={ui.btnSecondary} onClick={() => setConfirm(true)}>
                  {d.remove}
                </button>
              ))}
          </div>
        </section>
      )}
    </>
  );
}
