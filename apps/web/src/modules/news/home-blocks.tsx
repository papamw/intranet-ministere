import { Link } from 'react-router-dom';
import { dayParts, formatDate } from '../../core/format';
import type { HomeBlockComponent } from '../../core/home/blockComponents';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './news.module.css';
import type { AgendaEvent, PostSummary } from './types';

const t = fr.home;

/** « À la une » : l'annonce épinglée par un éditeur (EF-10). */
const Pinned: HomeBlockComponent = ({ data }) => {
  const post = data as PostSummary | null;
  if (!post) return null;
  return (
    <section className={s.hero} aria-labelledby="pinned-title">
      <div className={s.heroBody}>
        <span className={s.heroTag}>{t.pinned}</span>
        <h2 id="pinned-title" className={s.heroTitle}>
          {post.reference ? `${post.reference} : ` : ''}
          {post.title}
        </h2>
        <p className={s.heroText}>
          {post.category?.name ?? ''}
          {post.publishedAt ? ` · ${formatDate(post.publishedAt)}` : ''}
          {post.author ? ` · ${post.author.firstName} ${post.author.lastName}` : ''}
          {post.excerpt ? ` — ${post.excerpt}` : ''}
        </p>
        <Link className={s.heroLink} to={`/actualites/${post.id}`}>
          {t.readMore}
          <span className={ui.vh}> : {post.title}</span>
        </Link>
      </div>
    </section>
  );
};

/** « Actualités récentes » : les 5 dernières publiées (EF-12). */
const RecentNews: HomeBlockComponent = ({ data, title }) => {
  const items = data as PostSummary[];
  return (
    <section className={ui.card} aria-labelledby="recent-news-title">
      <div className={`${ui.row} ${ui.spread}`}>
        <h2 id="recent-news-title" className={ui.cardTitle}>
          {title}
        </h2>
        <Link to="/actualites">{t.seeAll}</Link>
      </div>
      {items.length === 0 ? (
        <p className={ui.muted}>{t.noNews}</p>
      ) : (
        <ul className={s.recentList}>
          {items.map((p) => (
            <li key={p.id}>
              <Link className={s.recentItem} to={`/actualites/${p.id}`}>
                <span className={ui.pill}>{p.category?.name ?? ''}</span>
                <span className={s.recentTitle}>{p.title}</span>
                <span className={ui.muted}>
                  {p.publishedAt ? formatDate(p.publishedAt) : ''}
                  {p.author ? ` · ${p.author.firstName} ${p.author.lastName}` : ''}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

/** « Agenda » : les prochains événements saisis par les éditeurs (EF-13). */
const Agenda: HomeBlockComponent = ({ data, title }) => {
  const events = data as AgendaEvent[];
  return (
    <section className={ui.card} aria-labelledby="agenda-title">
      <h2 id="agenda-title" className={ui.cardTitle}>
        {title}
      </h2>
      {events.length === 0 ? (
        <p className={ui.muted}>{t.noEvents}</p>
      ) : (
        <ul className={s.agendaList}>
          {events.map((e) => {
            const { day, month } = dayParts(e.date);
            return (
              <li key={e.id} className={s.agendaItem}>
                <span className={s.agendaDate} aria-hidden="true">
                  <span className={s.agendaDay}>{day}</span>
                  <span className={s.agendaMonth}>{month}</span>
                </span>
                <span className={s.agendaText}>
                  <span className={s.agendaTitle}>{e.title}</span>
                  <span className={ui.muted}>
                    {formatDate(e.date)}
                    {e.time ? ` · ${e.time}` : ''}
                    {e.location ? ` · ${e.location}` : ''}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default { pinned: Pinned, 'recent-news': RecentNews, agenda: Agenda };
