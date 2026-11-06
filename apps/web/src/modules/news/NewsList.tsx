import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import { useCan } from '../../core/auth/AuthContext';
import { Pagination } from '../../core/ui/Pagination';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './news.module.css';
import { PostList } from './PostList';
import type { Category, Page, PostSummary } from './types';

const PAGE_SIZE = 10;

/** Liste des publications, plus récentes d'abord, filtrée par catégorie (EF-20). */
export function NewsList() {
  const [params, setParams] = useSearchParams();
  const category = params.get('categorie') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1);
  const canSubmit = useCan('news.submit');

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (category) query.set('category', category);
  const posts = useApi<Page<PostSummary>>(`/news?${query}`);
  const categories = useApi<{ items: Category[] }>('/news/categories');

  const link = (id: string) => (id ? `/actualites?categorie=${id}` : '/actualites');
  return (
    <>
      <Head title={fr.news.title} subtitle={fr.news.subtitle}>
        {canSubmit && (
          <Link className={ui.btn} to="/actualites/nouvelle">
            {fr.news.publish}
          </Link>
        )}
      </Head>

      <nav className={s.filters} aria-label={fr.news.categoryFilter}>
        <Link to={link('')} aria-current={category === '' ? 'true' : undefined}>
          {fr.news.all}
        </Link>
        {categories.state.status === 'ready' &&
          categories.state.data.items.map((c) => (
            <Link key={c.id} to={link(c.id)} aria-current={category === c.id ? 'true' : undefined}>
              {c.name}
            </Link>
          ))}
      </nav>

      <Loadable state={posts.state} reload={posts.reload}>
        {(data) => (
          <>
            <PostList posts={data.items} empty={fr.news.none} />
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
