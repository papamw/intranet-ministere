import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ApiError, api } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { formatDate, formatSize } from '../../core/format';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './statistics.module.css';
import type { PublicationDetail } from './types';

const t = fr.statistics;
const d = t.detail;
const none = t.labels.none;

export function PublicationDetailPage() {
  const { id = '' } = useParams();
  const publication = useApi<PublicationDetail>(`/statistics/publications/${id}`);
  return (
    <Loadable state={publication.state} reload={publication.reload}>
      {(data) => <Detail data={data} reload={publication.reload} />}
    </Loadable>
  );
}

function Detail({ data, reload }: { data: PublicationDetail; reload(): void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [message, setMessage] = useState('');
  const [error, setError] = useState((location.state as { error?: string } | null)?.error ?? '');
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
  const post = (action: string) => () => api.post(`/statistics/publications/${data.id}/${action}`);

  async function upload(file: File) {
    const form = new FormData();
    form.append('file', file);
    await run(
      () => api.upload(`/statistics/publications/${data.id}/file`, form),
      d.fileAdded(file.name),
    );
  }

  async function remove() {
    setError('');
    try {
      await api.delete(`/statistics/publications/${data.id}`);
      navigate('/statistiques/brouillons', { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    }
  }

  return (
    <>
      <Head title={data.title}>
        <Link to="/statistiques" className={ui.btnSecondary}>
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
            <dt>{t.labels.year}</dt>
            <dd>{data.year ?? none}</dd>
          </div>
          <div>
            <dt>{t.labels.publishedAt}</dt>
            <dd>{data.publishedAt ? formatDate(data.publishedAt) : none}</dd>
          </div>
          {manage && (
            <div>
              <dt>{t.labels.status}</dt>
              <dd>
                <span className={`${ui.pill} ${data.status === 'draft' ? s.draft : ''}`}>
                  {t.status[data.status]}
                </span>
              </dd>
            </div>
          )}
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

      <section className={ui.card} aria-labelledby="stat-file-title">
        <h2 id="stat-file-title" className={ui.cardTitle}>
          {d.file}
        </h2>
        {data.file ? (
          <p>
            {data.file.scanStatus && data.file.scanStatus !== 'clean' ? (
              <span>{data.file.name}</span>
            ) : (
              <a href={`/api/statistics/publications/${data.id}/file`}>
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
        {manage && data.status === 'draft' && (
          <div className={ui.field}>
            <label className={ui.label} htmlFor="stat-upload">
              {data.file ? d.replaceFile : d.addFile}
            </label>
            <input
              id="stat-upload"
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

      {manage && (
        <section className={ui.card} aria-labelledby="stat-manage-title">
          <h2 id="stat-manage-title" className={ui.cardTitle}>
            {d.manage}
          </h2>
          <div className={ui.row}>
            <Link className={ui.btnSecondary} to={`/statistiques/${data.id}/modifier`}>
              {d.edit}
            </Link>
            {data.status === 'draft' ? (
              <button
                type="button"
                className={ui.btn}
                disabled={busy}
                onClick={() => void run(post('publish'), d.published)}
              >
                {d.publish}
              </button>
            ) : (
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
