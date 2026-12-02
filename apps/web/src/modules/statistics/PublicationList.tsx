import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import { formatDate } from '../../core/format';
import { Pagination } from '../../core/ui/Pagination';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './statistics.module.css';
import type { Kind, Page, Publication } from './types';

const t = fr.statistics;
const PAGE_SIZE = 10;
const KINDS = Object.keys(t.kind) as Kind[];

/** Liste des publications : publiées (tous les lecteurs) ou brouillons (responsables). */
export function PublicationList({ drafts = false }: { drafts?: boolean }) {
  const [params, setParams] = useSearchParams();
  const kind = params.get('type') ?? '';
  const year = params.get('annee') ?? '';
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);
  const [text, setText] = useState(q);

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (drafts) query.set('scope', 'drafts');
  if (kind) query.set('kind', kind);
  if (year) query.set('year', year);
  if (q) query.set('q', q);
  const list = useApi<Page<Publication>>(`/statistics/publications?${query}`);
  const years = useApi<{ items: number[] }>('/statistics/years');

  const change = (changes: Record<string, string>) =>
    setParams((cur) => {
      const next = new URLSearchParams(cur);
      for (const [k, v] of Object.entries(changes)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      next.delete('page');
      return next;
    });

  function search(e: FormEvent) {
    e.preventDefault();
    change({ q: text.trim() });
  }

  const head = drafts ? t.drafts : { title: t.title, subtitle: t.subtitle };
  return (
    <>
      <Head title={head.title} subtitle={head.subtitle} />
      <form className={s.searchRow} onSubmit={search} role="search" aria-label={t.search}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="stat-search">
            {t.search}
          </label>
          <input
            id="stat-search"
            className={ui.input}
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="stat-kind">
            {t.filters.kind}
          </label>
          <select
            id="stat-kind"
            className={ui.input}
            value={kind}
            onChange={(e) => change({ type: e.target.value })}
          >
            <option value="">{t.filters.anyKind}</option>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {t.kind[k]}
              </option>
            ))}
          </select>
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="stat-year">
            {t.filters.year}
          </label>
          <select
            id="stat-year"
            className={ui.input}
            value={year}
            onChange={(e) => change({ annee: e.target.value })}
          >
            <option value="">{t.filters.anyYear}</option>
            {(years.state.status === 'ready' ? years.state.data.items : []).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={ui.btn}>
          {t.searchButton}
        </button>
      </form>
      <Loadable state={list.state} reload={list.reload}>
        {(data) => (
          <>
            {data.items.length === 0 ? (
              <p className={ui.muted}>{t.empty}</p>
            ) : (
              <ul className={s.list}>
                {data.items.map((x) => (
                  <li key={x.id}>
                    <Link className={s.item} to={`/statistiques/${x.id}`}>
                      <span className={s.itemHead}>
                        <span className={s.itemTitle}>{x.title}</span>
                        <span className={ui.pill}>{t.kind[x.kind]}</span>
                        {x.status === 'draft' && (
                          <span className={`${ui.pill} ${s.draft}`}>{t.status.draft}</span>
                        )}
                      </span>
                      <span className={ui.muted}>
                        {[
                          x.year ? `${t.labels.year} ${x.year}` : '',
                          x.publishedAt
                            ? `${t.labels.publishedAt} ${formatDate(x.publishedAt)}`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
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
