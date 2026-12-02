import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import { Pagination } from '../../core/ui/Pagination';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './news.module.css';
import { PostList } from './PostList';
import type { NewsStatus, Page, PostSummary } from './types';

const PAGE_SIZE = 10;

/** File de publications filtrée par état : « Mes publications » (auteur) et « À valider » (éditeurs). */
export function StatusList({
  endpoint,
  title,
  subtitle,
  defaultStatus,
  statuses,
  emptyText,
  basePath,
}: {
  endpoint: '/news/mine' | '/news/moderation';
  title: string;
  subtitle: string;
  defaultStatus: NewsStatus | '';
  statuses: NewsStatus[];
  emptyText: string;
  basePath: string;
}) {
  const [params, setParams] = useSearchParams();
  const status = (params.get('etat') as NewsStatus | null) ?? defaultStatus;
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (status) query.set('status', status);
  const posts = useApi<Page<PostSummary>>(`${endpoint}?${query}`);

  return (
    <>
      <Head title={title} subtitle={subtitle} />
      <nav className={s.filters} aria-label={fr.news.moderation.filter}>
        {endpoint === '/news/mine' && (
          <Link to={basePath} aria-current={status === '' ? 'true' : undefined}>
            {fr.news.all}
          </Link>
        )}
        {statuses.map((st) => (
          <Link
            key={st}
            to={`${basePath}?etat=${st}`}
            aria-current={status === st ? 'true' : undefined}
          >
            {fr.news.status[st]}
          </Link>
        ))}
      </nav>
      <Loadable state={posts.state} reload={posts.reload}>
        {(data) => (
          <>
            <PostList posts={data.items} empty={emptyText} />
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
