import { useState } from 'react';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { formatDateTime, formatSize } from '../../core/format';
import { SelectField } from '../../core/ui/Form';
import { Pagination } from '../../core/ui/Pagination';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Loadable } from './Loadable';
import { SectionHead } from './SectionHead';

const t = fr.admin.files;
type Status = 'infected' | 'error' | 'pending';

interface StoredFile {
  id: string;
  name: string;
  size: number;
  scanStatus: Status;
  scanResult: string | null;
  ownerModule: string;
  createdAt: string;
}
interface FilePage {
  items: StoredFile[];
  total: number;
  page: number;
  pageSize: number;
}

/** Suivi des fichiers déposés : quarantaine, analyses en échec ou en attente (EF-34). */
export function FilesSection() {
  const [status, setStatus] = useState<Status>('infected');
  const [page, setPage] = useState(1);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const files = useApi<FilePage>(`/admin/files?status=${status}&page=${page}&pageSize=25`);

  async function act(run: () => Promise<unknown>, done: string) {
    setError('');
    setMessage('');
    try {
      await run();
      setMessage(done);
      setConfirming(null);
      files.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    }
  }

  return (
    <>
      <SectionHead title={t.title} subtitle={t.subtitle} />
      <section className={ui.card} aria-label={t.table}>
        <SelectField
          label={t.status}
          value={status}
          onChange={(v) => {
            setStatus(v as Status);
            setPage(1);
            setConfirming(null);
          }}
          options={(['infected', 'error', 'pending'] as const).map((v) => ({
            value: v,
            label: t.statuses[v],
          }))}
        />
        <div role="status">{message && <p className={ui.success}>{message}</p>}</div>
        <div role="alert">{error && <p className={ui.alert}>{error}</p>}</div>
        <Loadable state={files.state} reload={files.reload}>
          {(data) => (
            <>
              <div className={ui.tableWrap}>
                <table className={ui.table}>
                  <caption>{t.table}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t.name}</th>
                      <th scope="col">{t.module}</th>
                      <th scope="col">{t.size}</th>
                      <th scope="col">{t.date}</th>
                      <th scope="col">{t.result}</th>
                      <th scope="col">{t.actions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((f) => (
                      <tr key={f.id}>
                        <td>{f.name}</td>
                        <td>{f.ownerModule}</td>
                        <td className={ui.nowrap}>{formatSize(f.size)}</td>
                        <td className={ui.nowrap}>{formatDateTime(f.createdAt)}</td>
                        <td>{f.scanResult ?? fr.admin.common.none}</td>
                        <td>
                          {confirming === f.id ? (
                            <div className={ui.row}>
                              <span>{t.confirm(f.name)}</span>
                              <button
                                type="button"
                                className={ui.btn}
                                onClick={() =>
                                  void act(
                                    () => api.delete(`/admin/files/${f.id}`),
                                    t.removed(f.name),
                                  )
                                }
                              >
                                {t.confirmYes}
                              </button>
                              <button
                                type="button"
                                className={ui.btnSecondary}
                                onClick={() => setConfirming(null)}
                              >
                                {t.cancel}
                              </button>
                            </div>
                          ) : (
                            <div className={ui.row}>
                              <button
                                type="button"
                                className={ui.btnSecondary}
                                aria-label={t.rescanLabel(f.name)}
                                onClick={() =>
                                  void act(
                                    () => api.post(`/admin/files/${f.id}/rescan`),
                                    t.rescanned(f.name),
                                  )
                                }
                              >
                                {t.rescan}
                              </button>
                              {f.scanStatus !== 'pending' && (
                                <button
                                  type="button"
                                  className={ui.btnSecondary}
                                  aria-label={t.removeLabel(f.name)}
                                  onClick={() => setConfirming(f.id)}
                                >
                                  {t.remove}
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {data.items.length === 0 && <p className={ui.empty}>{t.none}</p>}
              </div>
              <Pagination
                page={data.page}
                pageSize={data.pageSize}
                total={data.total}
                onChange={setPage}
              />
            </>
          )}
        </Loadable>
      </section>
    </>
  );
}
