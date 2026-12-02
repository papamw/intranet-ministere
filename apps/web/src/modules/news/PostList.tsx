import { Link } from 'react-router-dom';
import { formatDate } from '../../core/format';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './news.module.css';
import type { PostSummary } from './types';

/** Un état qui n'est pas « publiée » est dit en toutes lettres, jamais par la seule couleur (EA-06). */
export function statusLabel(post: Pick<PostSummary, 'status' | 'scheduled'>): string | null {
  if (post.scheduled) return fr.news.status.scheduled!;
  return post.status === 'published' ? null : (fr.news.status[post.status] ?? post.status);
}

export function PostList({ posts, empty }: { posts: PostSummary[]; empty: string }) {
  if (posts.length === 0) return <p className={ui.muted}>{empty}</p>;
  return (
    <ul className={s.posts}>
      {posts.map((p) => {
        const status = statusLabel(p);
        return (
          <li key={p.id} className={s.post}>
            <div className={s.postTags}>
              {p.category && <span className={ui.pill}>{p.category.name}</span>}
              {p.reference && <span className={ui.pill}>{p.reference}</span>}
              {p.pinned && <span className={ui.pill}>{fr.news.read_.pinned}</span>}
              {status && <span className={`${ui.pill} ${s.tagStatus}`}>{status}</span>}
            </div>
            <h2 className={s.postTitle}>
              <Link to={`/actualites/${p.id}`}>{p.title}</Link>
            </h2>
            <p className={ui.muted}>
              {p.publishedAt ? formatDate(p.publishedAt) : formatDate(p.updatedAt)}
              {p.author ? ` · ${fr.news.by} ${p.author.firstName} ${p.author.lastName}` : ''}
            </p>
            {p.excerpt && <p className={s.excerpt}>{p.excerpt}</p>}
          </li>
        );
      })}
    </ul>
  );
}
