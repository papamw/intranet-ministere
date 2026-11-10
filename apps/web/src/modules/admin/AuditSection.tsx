import { useState } from 'react';
import { useApi } from '../../core/api/useApi';
import { SelectField, TextField } from '../../core/ui/Form';
import { Pagination } from '../../core/ui/Pagination';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './admin.module.css';
import { Loadable } from './Loadable';
import { SectionHead } from './SectionHead';
import type { AuditEntry, Page } from './types';

const t = fr.admin.audit;
const PAGE_SIZE = 25;

/** Dates au format jj/mm/aaaa, fuseau Africa/Dakar (ENF-07). */
const dateTime = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Africa/Dakar',
});

const actionLabel = (code: string) => t.actions[code] ?? code;

export function AuditSection() {
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (action) params.set('action', action);
  // Les dates saisies couvrent des journées entières, à l'heure de Dakar (UTC+0).
  if (from) params.set('from', `${from}T00:00:00.000Z`);
  if (to) params.set('to', `${to}T23:59:59.999Z`);

  const entries = useApi<Page<AuditEntry>>(`/admin/audit?${params}`);
  const actions = useApi<{ items: string[] }>('/admin/audit/actions');
  const actionOptions = actions.state.status === 'ready' ? actions.state.data.items : [];
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };

  // Même filtres que la liste, sans pagination (EF-64).
  const exportParams = new URLSearchParams();
  if (action) exportParams.set('action', action);
  if (from) exportParams.set('from', `${from}T00:00:00.000Z`);
  if (to) exportParams.set('to', `${to}T23:59:59.999Z`);

  return (
    <>
      <SectionHead title={t.title} subtitle={t.subtitle}>
        <a
          className={ui.btnSecondary}
          href={`/api/admin/audit/export?${exportParams}`}
          aria-describedby="audit-export-help"
        >
          {t.export}
        </a>
      </SectionHead>
      <p id="audit-export-help" className={ui.muted}>
        {t.exportHelp}
      </p>
      <section className={ui.card} aria-label={t.table}>
        <div className={ui.grid}>
          <SelectField
            label={t.action}
            value={action}
            onChange={reset(setAction)}
            options={[
              { value: '', label: t.allActions },
              ...actionOptions.map((a) => ({ value: a, label: actionLabel(a) })),
            ]}
          />
          <TextField label={t.from} type="date" value={from} onChange={reset(setFrom)} />
          <TextField label={t.to} type="date" value={to} onChange={reset(setTo)} />
        </div>

        <Loadable state={entries.state} reload={entries.reload}>
          {(data) => (
            <>
              <div className={ui.tableWrap}>
                <table className={ui.table}>
                  <caption>{t.table}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t.date}</th>
                      <th scope="col">{t.user}</th>
                      <th scope="col">{fr.admin.audit.action}</th>
                      <th scope="col">{t.object}</th>
                      <th scope="col">{t.ip}</th>
                      <th scope="col">{t.details}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((e) => (
                      <tr key={e.id}>
                        <td className={ui.nowrap}>{dateTime.format(new Date(e.occurredAt))}</td>
                        <td>
                          {e.user
                            ? `${e.user.firstName} ${e.user.lastName} (${e.user.employeeNumber})`
                            : t.system}
                        </td>
                        <td>{actionLabel(e.action)}</td>
                        <td>
                          {e.objectType
                            ? `${e.objectType}${e.objectId ? ` ${e.objectId.slice(0, 8)}` : ''}`
                            : fr.admin.common.none}
                        </td>
                        <td className={ui.nowrap}>{e.ipAddress ?? fr.admin.common.none}</td>
                        <td>
                          {e.details ? (
                            <details className={s.details}>
                              <summary
                                aria-label={`${t.showDetails} ${t.details.toLowerCase()} : ${actionLabel(e.action)}`}
                              >
                                {t.showDetails}
                              </summary>
                              <pre>{JSON.stringify(e.details, null, 2)}</pre>
                            </details>
                          ) : (
                            fr.admin.common.none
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
