import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { formatDate, formatDateTime } from '../../core/format';
import { TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { AccessChooser, type AccessChoice } from './AccessChooser';
import {
  AccessPill,
  ConfirmButton,
  DownloadIcon,
  downloadUrl,
  formatSize,
  Head,
  Loadable,
  StatusTag,
} from './common';
import s from './documents.module.css';
import type { FileDetail } from './types';

const t = fr.documents;
const d = t.detail;

/** Fiche d'un fichier : informations, téléchargement, versions (EF-36), organisation et niveau d'accès (EF-33). */
export function FileView() {
  const { id } = useParams();
  const file = useApi<FileDetail>(`/documents/files/${id}`);
  const [message, setMessage] = useState<string>();

  return (
    <Loadable state={file.state} reload={file.reload}>
      {(f) => (
        <div className={s.page}>
          <Head title={f.name}>
            {f.abilities.download && (
              <a className={ui.btn} href={downloadUrl(f.id)} download>
                <DownloadIcon />
                {t.download}
              </a>
            )}
          </Head>
          <div role="status">{message && <p className={ui.success}>{message}</p>}</div>

          <section className={ui.card} aria-label={f.name}>
            <dl className={s.meta}>
              <dt>{t.columns.space}</dt>
              <dd>
                <Link to={`/documents/espaces/${f.space.id}`}>{f.space.name}</Link>
                {f.breadcrumb.map((b) => (
                  <span key={b.id}>
                    {' › '}
                    <Link to={`/documents/espaces/${f.space.id}?dossier=${b.id}`}>{b.name}</Link>
                  </span>
                ))}
              </dd>
              <dt>{t.columns.owner}</dt>
              <dd>{f.owner.name}</dd>
              <dt>{t.columns.updatedAt}</dt>
              <dd>{formatDate(f.updatedAt)}</dd>
              <dt>{t.columns.size}</dt>
              <dd>{formatSize(f.size)}</dd>
              <dt>{t.columns.access}</dt>
              <dd>
                <AccessPill level={f.accessLevel} />
                {f.restricted &&
                  f.accessLevel === 'restricted' &&
                  ` ${[...f.restricted.users, ...f.restricted.departments].map((x) => x.name).join(', ')}`}
              </dd>
              {f.status && f.status !== 'clean' && (
                <>
                  <dt>{t.columns.status}</dt>
                  <dd>
                    <StatusTag status={f.status} />
                  </dd>
                </>
              )}
            </dl>
            {!f.available && <p className={ui.notice}>{d.notAvailable}</p>}
          </section>

          <Versions file={f} />

          {(f.abilities.rename || f.abilities.changeAccess || f.abilities.delete) && (
            <Manage
              file={f}
              onSaved={() => {
                setMessage(d.saved);
                file.reload();
              }}
            />
          )}
        </div>
      )}
    </Loadable>
  );
}

function Versions({ file }: { file: FileDetail }) {
  if (file.versions.length === 0) return null;
  return (
    <section className={s.tableWrap} aria-labelledby="versions-title">
      <table className={s.table}>
        <caption id="versions-title" className={ui.cardTitle}>
          {d.versions}
        </caption>
        <thead>
          <tr>
            <th scope="col">{d.versions}</th>
            <th scope="col">{d.uploadedBy}</th>
            <th scope="col">{t.columns.updatedAt}</th>
            <th scope="col">{t.columns.size}</th>
            <th scope="col">
              <span className={ui.vh}>{t.columns.actions}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {file.versions.map((v) => (
            <tr key={v.id}>
              <td>
                {d.version(v.version)}
                {v.current && <span className={s.small}> · {d.current}</span>}{' '}
                <StatusTag status={v.status} />
              </td>
              <td>{v.uploadedBy.name}</td>
              <td>{formatDateTime(v.createdAt)}</td>
              <td>{formatSize(v.size)}</td>
              <td>
                {v.status === 'clean' && (
                  <a
                    className={s.iconButton}
                    href={downloadUrl(file.id, v.id)}
                    download
                    aria-label={`${t.download} : ${d.version(v.version)}`}
                  >
                    <DownloadIcon />
                  </a>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Manage({ file, onSaved }: { file: FileDetail; onSaved(): void }) {
  const navigate = useNavigate();
  const [name, setName] = useState(file.name);
  const [access, setAccess] = useState<AccessChoice>({
    level: file.accessLevel,
    users: file.restricted?.users ?? [],
    departments: file.restricted?.departments ?? [],
  });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save(body: object) {
    setBusy(true);
    setError(undefined);
    try {
      await api.patch(`/documents/files/${file.id}`, body);
      onSaved();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api.delete(`/documents/files/${file.id}`);
      navigate(`/documents/espaces/${file.space.id}`, { state: { message: d.deleted } });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
      setBusy(false);
    }
  }

  return (
    <section className={`${ui.card} ${ui.stack}`} aria-labelledby="manage-title">
      <h2 id="manage-title" className={ui.cardTitle}>
        {t.columns.actions}
      </h2>
      <div role="alert">{error && <p className={ui.alert}>{error}</p>}</div>

      {file.abilities.rename && (
        <form
          className={ui.form}
          noValidate
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void save({ name });
          }}
        >
          <TextField label={d.renameLabel} value={name} onChange={setName} required />
          <div>
            <button type="submit" className={ui.btnSecondary} disabled={busy || name === file.name}>
              {d.rename}
            </button>
          </div>
        </form>
      )}

      {file.abilities.changeAccess && (
        <form
          className={ui.form}
          noValidate
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void save({
              accessLevel: access.level,
              ...(access.level === 'restricted'
                ? {
                    restricted: {
                      users: access.users.map((u) => u.id),
                      departments: access.departments.map((x) => x.id),
                    },
                  }
                : {}),
            });
          }}
        >
          <AccessChooser levels={file.accessLevels} value={access} onChange={setAccess} />
          <div>
            <button type="submit" className={ui.btnSecondary} disabled={busy}>
              {d.changeAccess}
            </button>
          </div>
        </form>
      )}

      {file.abilities.delete && (
        <ConfirmButton
          label={d.delete}
          question={d.confirmDelete(file.name)}
          busy={busy}
          onConfirm={() => void remove()}
        />
      )}
    </section>
  );
}
