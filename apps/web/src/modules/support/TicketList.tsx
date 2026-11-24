import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import { formatDate } from '../../core/format';
import { Pagination } from '../../core/ui/Pagination';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './support.module.css';
import type { Page, Status, TicketSummary } from './types';

const t = fr.support;
const PAGE_SIZE = 10;
const STATUSES: Status[] = ['new', 'in_progress', 'waiting_requester', 'resolved', 'closed'];

/** Liste des demandes : les miennes (`mine`) ou toutes (`all`, techniciens). */
export function TicketList({ scope }: { scope: 'mine' | 'all' }) {
  const [params, setParams] = useSearchParams();
  const status = params.get('etat') ?? '';
  const assignee = params.get('attribution') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);
  const base = scope === 'all' ? '/support/toutes' : '/support';

  const query = new URLSearchParams({ scope, page: String(page), pageSize: String(PAGE_SIZE) });
  if (status) query.set('status', status);
  if (scope === 'all' && assignee) query.set('assignee', assignee);
  const tickets = useApi<Page<TicketSummary>>(`/support/tickets?${query}`);

  const link = (changes: Record<string, string>) => {
    const next = new URLSearchParams();
    if (status) next.set('etat', status);
    if (assignee && scope === 'all') next.set('attribution', assignee);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const q = next.toString();
    return q ? `${base}?${q}` : base;
  };

  const head = scope === 'all' ? t.all : t.mine;
  return (
    <>
      <Head title={head.title} subtitle={scope === 'all' ? t.all.subtitle : t.subtitle} />
      <nav className={s.filters} aria-label={t.filterStatus}>
        <Link to={link({ etat: '' })} aria-current={status === '' ? 'true' : undefined}>
          {t.anyStatus}
        </Link>
        {STATUSES.map((st) => (
          <Link key={st} to={link({ etat: st })} aria-current={status === st ? 'true' : undefined}>
            {t.status[st]}
          </Link>
        ))}
      </nav>
      {scope === 'all' && (
        <nav className={s.filters} aria-label={t.filterAssignee}>
          <Link to={link({ attribution: '' })} aria-current={assignee === '' ? 'true' : undefined}>
            {t.all.anyone}
          </Link>
          <Link
            to={link({ attribution: 'none' })}
            aria-current={assignee === 'none' ? 'true' : undefined}
          >
            {t.all.unassigned}
          </Link>
          <Link
            to={link({ attribution: 'me' })}
            aria-current={assignee === 'me' ? 'true' : undefined}
          >
            {t.all.mineAssigned}
          </Link>
        </nav>
      )}
      <Loadable state={tickets.state} reload={tickets.reload}>
        {(data) => (
          <>
            {data.items.length === 0 ? (
              <p className={ui.muted}>{scope === 'all' ? t.all.empty : t.mine.empty}</p>
            ) : (
              <ul className={s.list}>
                {data.items.map((tk) => (
                  <li key={tk.id}>
                    <Link className={s.item} to={`/support/${tk.id}`}>
                      <span className={s.itemHead}>
                        <span className={s.ref}>{tk.reference}</span>
                        <span className={s.itemTitle}>{tk.title}</span>
                        <span className={ui.pill}>{t.status[tk.status]}</span>
                        {tk.urgency === 'high' && (
                          <span className={`${ui.pill} ${s.urgent}`}>
                            {t.labels.urgency} : {t.urgency.high.toLowerCase()}
                          </span>
                        )}
                      </span>
                      <span className={ui.muted}>
                        {t.category[tk.category]}
                        {scope === 'all' && tk.requester
                          ? ` · ${tk.requester.firstName} ${tk.requester.lastName}`
                          : ''}
                        {tk.assignee
                          ? ` · ${t.labels.assignee} : ${tk.assignee.firstName} ${tk.assignee.lastName}`
                          : ''}
                        {` · ${formatDate(tk.updatedAt)}`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onChange={(p) =>
                setParams((cur) => {
                  const next = new URLSearchParams(cur);
                  next.set('page', String(p));
                  return next;
                })
              }
            />
          </>
        )}
      </Loadable>
    </>
  );
}
