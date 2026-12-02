import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import { formatDate } from '../../core/format';
import { Pagination } from '../../core/ui/Pagination';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { AccessPill, ExtBadge, formatSize, Head, Loadable, StatusTag } from './common';
import s from './documents.module.css';
import type { FileSummary, Page } from './types';

const t = fr.documents;

/** « Parcourir mes fichiers » (EF-37) : tout ce que j'ai déposé, avec l'état de l'analyse antivirus. */
export function MyFiles() {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page') ?? 1);
  const list = useApi<Page<FileSummary>>(`/documents/mine?page=${page}`);

  return (
    <div className={s.page}>
      <Head title={t.mine.title} subtitle={t.mine.subtitle} />
      <Loadable state={list.state} reload={list.reload}>
        {(data) =>
          data.items.length === 0 ? (
            <p className={`${ui.card} ${ui.muted}`}>{t.mine.empty}</p>
          ) : (
            <>
              <div className={s.tableWrap}>
                <table className={s.table}>
                  <caption className={ui.vh}>{t.mine.title}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Type</th>
                      <th scope="col">{t.columns.name}</th>
                      <th scope="col">{t.columns.space}</th>
                      <th scope="col">{t.columns.size}</th>
                      <th scope="col">{t.columns.updatedAt}</th>
                      <th scope="col">{t.columns.access}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((f) => (
                      <tr key={f.id}>
                        <td>
                          <ExtBadge ext={f.extension} />
                        </td>
                        <td>
                          <span className={s.nameText}>
                            <Link to={`/documents/fichiers/${f.id}`}>{f.name}</Link>
                            <StatusTag status={f.status} />
                          </span>
                        </td>
                        <td>{f.space?.name}</td>
                        <td>{formatSize(f.size)}</td>
                        <td>{formatDate(f.updatedAt)}</td>
                        <td>
                          <AccessPill level={f.accessLevel} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.total > data.pageSize && (
                <Pagination
                  page={data.page}
                  pageSize={data.pageSize}
                  total={data.total}
                  onChange={(p) => setParams({ page: String(p) })}
                />
              )}
            </>
          )
        }
      </Loadable>
    </div>
  );
}
