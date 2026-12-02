import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import { formatDate } from '../../core/format';
import { Pagination } from '../../core/ui/Pagination';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './documentation.module.css';
import { Head } from './Head';
import { Loadable } from './Loadable';
import type { Kind, Page, Status, TextSummary } from './types';

const t = fr.documentation;
const PAGE_SIZE = 10;
const KINDS = Object.keys(t.kind) as Kind[];

const statusClass = (st: Status) =>
  st === 'repealed' ? s.repealed : st === 'draft' ? s.draft : '';

/** Liste des textes : publiés (tous les lecteurs) ou brouillons (responsables). */
export function TextList({ drafts = false }: { drafts?: boolean }) {
  const [params, setParams] = useSearchParams();
  const kind = params.get('type') ?? '';
  const status = params.get('statut') ?? '';
  const year = params.get('annee') ?? '';
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);
  const [text, setText] = useState(q);

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (drafts) {
    query.set('scope', 'all');
    query.set('status', 'draft');
  } else if (status) query.set('status', status);
  if (kind) query.set('kind', kind);
  if (year) query.set('year', year);
  if (q) query.set('q', q);
  const texts = useApi<Page<TextSummary>>(`/documentation/texts?${query}`);
  const years = useApi<{ items: number[] }>('/documentation/years');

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
          <label className={ui.label} htmlFor="doc-search">
            {t.search}
          </label>
          <input
            id="doc-search"
            className={ui.input}
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="doc-kind">
            {t.filters.kind}
          </label>
          <select
            id="doc-kind"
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
        {!drafts && (
          <div className={ui.field}>
            <label className={ui.label} htmlFor="doc-status">
              {t.filters.status}
            </label>
            <select
              id="doc-status"
              className={ui.input}
              value={status}
              onChange={(e) => change({ statut: e.target.value })}
            >
              <option value="">{t.filters.anyStatus}</option>
              <option value="in_force">{t.status.in_force}</option>
              <option value="repealed">{t.status.repealed}</option>
            </select>
          </div>
        )}
        <div className={ui.field}>
          <label className={ui.label} htmlFor="doc-year">
            {t.filters.year}
          </label>
          <select
            id="doc-year"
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
      <Loadable state={texts.state} reload={texts.reload}>
        {(data) => (
          <>
            {data.items.length === 0 ? (
              <p className={ui.muted}>{t.empty}</p>
            ) : (
              <ul className={s.list}>
                {data.items.map((x) => (
                  <li key={x.id}>
                    <Link className={s.item} to={`/documentation/${x.id}`}>
                      <span className={s.itemHead}>
                        <span className={s.itemTitle}>{x.title}</span>
                        <span className={ui.pill}>{t.kind[x.kind]}</span>
                        <span className={`${ui.pill} ${statusClass(x.status)}`}>
                          {t.status[x.status]}
                        </span>
                      </span>
                      <span className={ui.muted}>
                        {x.reference ? `${x.reference} · ` : ''}
                        {x.effectiveOn
                          ? `${t.labels.effectiveOn} ${formatDate(x.effectiveOn)}`
                          : x.signedOn
                            ? `${t.labels.signedOn} ${formatDate(x.signedOn)}`
                            : ''}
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
