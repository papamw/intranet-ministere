import { useState } from 'react';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { formatDate } from '../../core/format';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { ExtBadge, FolderBadge, Head, Loadable } from './common';
import s from './documents.module.css';
import type { Trash } from './types';

const t = fr.documents;

/** Corbeille (EF-35) : restauration pendant 30 jours, puis effacement définitif par le serveur. */
export function TrashView() {
  const trash = useApi<Trash>('/documents/trash');
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();

  async function restore(kind: 'files' | 'folders', id: string) {
    setMessage(undefined);
    try {
      await api.post(`/documents/${kind}/${id}/restore`);
      setMessage({ ok: true, text: t.trash.restored });
      trash.reload();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof ApiError ? e.message : fr.errors.generic });
    }
  }

  return (
    <div className={s.page}>
      <Loadable state={trash.state} reload={trash.reload}>
        {(data) => (
          <>
            <Head title={t.trash.title} subtitle={t.trash.subtitle(data.retentionDays)} />
            <div role="status">{message?.ok && <p className={ui.success}>{message.text}</p>}</div>
            <div role="alert">
              {message && !message.ok && <p className={ui.alert}>{message.text}</p>}
            </div>
            {data.files.length + data.folders.length === 0 ? (
              <p className={`${ui.card} ${ui.muted}`}>{t.trash.empty}</p>
            ) : (
              <div className={s.tableWrap}>
                <table className={s.table}>
                  <caption className={ui.vh}>{t.trash.title}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Type</th>
                      <th scope="col">{t.columns.name}</th>
                      <th scope="col">{t.columns.space}</th>
                      <th scope="col">{t.trash.purgeAt}</th>
                      <th scope="col">
                        <span className={ui.vh}>{t.columns.actions}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.folders.map((f) => (
                      <tr key={f.id}>
                        <td>
                          <FolderBadge />
                        </td>
                        <td>
                          {f.name} <span className={s.small}>({t.folder})</span>
                        </td>
                        <td>{f.space.name}</td>
                        <td>{formatDate(f.purgeAt)}</td>
                        <td>
                          <button
                            type="button"
                            className={ui.btnSecondary}
                            aria-label={t.trash.restoreNamed(f.name)}
                            onClick={() => void restore('folders', f.id)}
                          >
                            {t.trash.restore}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {data.files.map((f) => (
                      <tr key={f.id}>
                        <td>
                          <ExtBadge ext={f.extension} />
                        </td>
                        <td>{f.name}</td>
                        <td>{f.space?.name}</td>
                        <td>{formatDate(f.purgeAt)}</td>
                        <td>
                          <button
                            type="button"
                            className={ui.btnSecondary}
                            aria-label={t.trash.restoreNamed(f.name)}
                            onClick={() => void restore('files', f.id)}
                          >
                            {t.trash.restore}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Loadable>
    </div>
  );
}
