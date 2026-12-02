import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './training.module.css';
import { frDate } from './time';
import type { CourseList } from './types';

const t = fr.training;

/** Catalogue (FOR-01) : recherche et filtre par thème, dans l'adresse pour pouvoir partager la vue. */
export function Catalog() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const theme = params.get('theme') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [draft, setDraft] = useState(q);
  useEffect(() => setDraft(q), [q]);

  const query = new URLSearchParams();
  if (q) query.set('q', q);
  if (theme) query.set('theme', theme);
  if (page > 1) query.set('page', String(page));
  const { state, reload } = useApi<CourseList>(
    '/training/courses' + (query.size ? '?' + query.toString() : ''),
  );

  const update = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    update({ q: draft.trim(), page: '' });
  };

  return (
    <div className={ui.stack}>
      <Head title={t.title} subtitle={t.subtitle} />
      <form className={s.search} role="search" aria-label={t.catalog.form} onSubmit={submit}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="training-q">
            {t.catalog.search}
          </label>
          <input
            id="training-q"
            className={ui.input}
            type="search"
            value={draft}
            maxLength={100}
            onChange={(e) => setDraft(e.target.value)}
          />
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="training-theme">
            {t.catalog.theme}
          </label>
          <select
            id="training-theme"
            className={ui.input}
            value={theme}
            onChange={(e) => update({ theme: e.target.value, page: '' })}
          >
            <option value="">{t.catalog.allThemes}</option>
            {state.status === 'ready' &&
              state.data.themes.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
          </select>
        </div>
        <button type="submit" className={ui.btn}>
          {t.catalog.submit}
        </button>
      </form>
      <Loadable state={state} reload={reload}>
        {(data) => (
          <>
            <p role="status" className={ui.muted}>
              {data.total === 0 ? t.catalog.empty : t.catalog.count(data.total)}
            </p>
            <ul className={s.list}>
              {data.items.map((c) => (
                <li key={c.id}>
                  <article className={ui.card} aria-label={c.title}>
                    <h2 className={ui.cardTitle}>
                      <Link to={'/formations/' + c.id}>{c.title}</Link>
                    </h2>
                    <p>
                      {c.description.length > 200
                        ? c.description.slice(0, 200) + '…'
                        : c.description}
                    </p>
                    <div className={s.meta}>
                      {c.theme && <span className={ui.pill}>{c.theme}</span>}
                      <span>{t.mode[c.mode]}</span>
                      {c.duration && <span>{c.duration}</span>}
                      <span>
                        {c.nextSession
                          ? t.catalog.next(frDate(c.nextSession))
                          : t.catalog.noSession}
                      </span>
                      {!c.active && <span className={ui.pill}>{t.catalog.inactive}</span>}
                    </div>
                  </article>
                </li>
              ))}
            </ul>
            {data.total > data.pageSize && (
              <nav className={ui.pager} aria-label={t.catalog.pagination}>
                <button
                  type="button"
                  className={ui.btnSecondary}
                  disabled={page <= 1}
                  onClick={() => update({ page: String(page - 1) })}
                >
                  {t.catalog.previous}
                </button>
                <span>{t.catalog.pageOf(page, Math.ceil(data.total / data.pageSize))}</span>
                <button
                  type="button"
                  className={ui.btnSecondary}
                  disabled={page * data.pageSize >= data.total}
                  onClick={() => update({ page: String(page + 1) })}
                >
                  {t.catalog.nextPage}
                </button>
              </nav>
            )}
          </>
        )}
      </Loadable>
    </div>
  );
}
