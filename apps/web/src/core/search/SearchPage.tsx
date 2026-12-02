import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../api/useApi';
import { formatDate } from '../format';
import { Pagination } from '../ui/Pagination';
import ui from '../ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './search.module.css';

const t = fr.search;

interface Hit {
  id: string;
  title: string;
  excerpt: string;
  link: string;
  date?: string;
  meta?: string;
}
interface Group {
  type: string;
  label: string;
  hits: Hit[];
  total: number;
  unavailable?: boolean;
}
interface Results {
  query: string;
  page: number;
  pageSize: number;
  groups: Group[];
  total: number;
}

/** Résultats de la recherche globale (EF-04), groupés par type ; chaque module n'y montre que ce que l'utilisateur peut voir. */
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const type = params.get('type');
  const page = Number(params.get('page') ?? 1);
  const valid = q.length >= 2;
  const query = new URLSearchParams({ q });
  if (type) query.set('type', type);
  if (type && page > 1) query.set('page', String(page));
  const results = useApi<Results>(valid ? `/search?${query}` : null);

  useEffect(() => {
    document.title = `${t.pageTitle} — ${fr.appName}`;
  }, []);

  return (
    <div className={s.page}>
      <h1 className={s.title}>{valid ? t.title(q) : t.pageTitle}</h1>
      {!valid && <p className={ui.notice}>{t.tooShort}</p>}
      {valid && results.state.status === 'loading' && <p role="status">{fr.loading}</p>}
      {valid && results.state.status === 'error' && (
        <div role="alert" className={ui.stack}>
          <p className={ui.alert}>{results.state.message || t.error}</p>
          <div>
            <button type="button" className={ui.btnSecondary} onClick={results.reload}>
              {fr.nav.retry}
            </button>
          </div>
        </div>
      )}
      {valid && results.state.status === 'ready' && (
        <Body
          data={results.state.data}
          type={type}
          onPage={(p) => {
            const next = new URLSearchParams(params);
            next.set('page', String(p));
            setParams(next);
          }}
        />
      )}
    </div>
  );
}

function Body({
  data,
  type,
  onPage,
}: {
  data: Results;
  type: string | null;
  onPage(page: number): void;
}) {
  const shown = data.groups.filter((g) => g.hits.length > 0 || g.unavailable);
  return (
    <>
      <p role="status" className={ui.muted}>
        {data.total === 0 ? t.none(data.query) : t.count(data.total)}
      </p>
      {data.total === 0 && !shown.some((g) => g.unavailable) && (
        <p className={ui.muted}>{t.noneHint}</p>
      )}
      {type && (
        <p>
          <Link to={`/recherche?q=${encodeURIComponent(data.query)}`}>{t.allTypes}</Link>
        </p>
      )}
      {shown.map((g) => (
        <section key={g.type} className={s.group} aria-labelledby={`g-${g.type}`}>
          <h2 id={`g-${g.type}`} className={s.groupTitle}>
            {g.label} <span className={ui.muted}>({g.total})</span>
          </h2>
          {g.unavailable ? (
            <p className={ui.alert}>{t.unavailable}</p>
          ) : (
            <ul className={s.hits}>
              {g.hits.map((h) => (
                <li key={h.id} className={s.hit}>
                  <Link className={s.hitTitle} to={h.link}>
                    {h.title}
                  </Link>
                  {(h.meta || h.date) && (
                    <span className={s.hitMeta}>
                      {[h.meta, h.date ? formatDate(h.date) : null].filter(Boolean).join(' · ')}
                    </span>
                  )}
                  {h.excerpt && <span className={s.excerpt}>{h.excerpt}</span>}
                </li>
              ))}
            </ul>
          )}
          {!type && g.total > g.hits.length && (
            <Link to={`/recherche?q=${encodeURIComponent(data.query)}&type=${g.type}`}>
              {t.seeAll(g.label, g.total)}
            </Link>
          )}
          {type && (
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={g.total}
              onChange={onPage}
            />
          )}
        </section>
      ))}
    </>
  );
}
