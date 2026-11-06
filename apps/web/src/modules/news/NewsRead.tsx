import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import { formatDate, formatDateTime } from '../../core/format';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './news.module.css';
import { PostActions } from './PostActions';
import { statusLabel } from './PostList';
import type { PostDetail } from './types';

const t = fr.news.read_;

/** Page de lecture d'une publication (EF-21), avec les actions du circuit de validation (EF-23). */
export function NewsRead() {
  const { id } = useParams();
  const location = useLocation();
  const post = useApi<PostDetail>(`/news/${id}`);
  const [message, setMessage] = useState<string | undefined>(
    (location.state as { message?: string } | null)?.message,
  );

  return (
    <Loadable state={post.state} reload={post.reload}>
      {(p) => (
        <>
          <Head title={p.title} />
          <div role="status">{message && <p className={ui.success}>{message}</p>}</div>
          <article className={s.article}>
            <div className={s.postTags}>
              {p.category && <span className={ui.pill}>{p.category.name}</span>}
              {p.reference && (
                <span className={ui.pill} aria-label={`${t.reference} ${p.reference}`}>
                  {p.reference}
                </span>
              )}
              {p.pinned && <span className={ui.pill}>{t.pinned}</span>}
              {statusLabel(p) && (
                <span className={`${ui.pill} ${s.tagStatus}`}>{statusLabel(p)}</span>
              )}
            </div>

            <div className={s.meta}>
              {p.publishedAt && (
                <span>
                  {p.scheduled ? t.scheduledFor : t.published}{' '}
                  {p.scheduled ? formatDateTime(p.publishedAt) : formatDate(p.publishedAt)}
                </span>
              )}
              {p.author && (
                <span>
                  {fr.news.by} {p.author.firstName} {p.author.lastName}
                </span>
              )}
              {p.expiresAt && (
                <span>
                  {t.expires} : {formatDate(p.expiresAt)}
                </span>
              )}
            </div>

            {p.status === 'rejected' && p.rejectionReason && (
              <p className={ui.alert}>
                <strong>{t.reason} :</strong> {p.rejectionReason}
              </p>
            )}
            {p.supersededById && (
              <p className={ui.notice}>
                {t.superseded(p.versions.find((v) => v.id === p.supersededById)?.version ?? null)}{' '}
                <Link to={`/actualites/${p.supersededById}`}>{t.seeNew}</Link>
              </p>
            )}
            {p.locked && !p.supersededById && p.abilities.correct === false && (
              <p className={ui.muted}>{t.locked}</p>
            )}
            {p.status !== 'published' && !p.supersededById && (
              <p className={ui.muted}>{t.pendingNote}</p>
            )}

            {/* Corps assaini par le serveur avant l'enregistrement et avant l'affichage (ES-04). */}
            <div className={s.prose} dangerouslySetInnerHTML={{ __html: p.body }} />

            {p.versions.length > 1 && (
              <nav className={s.versions} aria-label={t.versions}>
                <span className={ui.muted}>{t.versions} :</span>
                {p.versions.map((v) =>
                  v.id === p.id ? (
                    <span key={v.id} className={ui.pill} aria-current="page">
                      {t.version(v.version)}
                    </span>
                  ) : (
                    <Link key={v.id} to={`/actualites/${v.id}`}>
                      {t.version(v.version)}
                    </Link>
                  ),
                )}
              </nav>
            )}

            <PostActions
              post={p}
              onChange={(next) => post.setData(() => next)}
              onMessage={setMessage}
            />
          </article>
        </>
      )}
    </Loadable>
  );
}
