import { Link } from 'react-router-dom';
import { formatDate } from '../../core/format';
import type { HomeBlockComponent } from '../../core/home/blockComponents';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './training.module.css';

const t = fr.training;

interface Upcoming {
  items: {
    sessionId: string;
    courseId: string;
    title: string;
    startsAt: string;
    mine: 'enrolled' | 'waitlist' | 'present' | 'absent' | null;
  }[];
}

/** « Prochaines formations » (FOR-08) : les trois prochaines sessions, avec l'inscription de l'agent. */
const UpcomingBlock: HomeBlockComponent = ({ data, title }) => {
  const upcoming = data as Upcoming | null;
  if (!upcoming) return null;
  return (
    <section className={ui.card} aria-labelledby="training-home-title">
      <div className={s.homeHead}>
        <h2 id="training-home-title" className={ui.cardTitle}>
          {title}
        </h2>
        <Link to="/formations">{t.home.seeAll}</Link>
      </div>
      {upcoming.items.length === 0 ? (
        <p className={ui.muted}>{t.home.none}</p>
      ) : (
        <ul className={s.homeList}>
          {upcoming.items.map((i) => (
            <li key={i.sessionId} className={s.homeItem}>
              <Link to={`/formations/${i.courseId}`}>{i.title}</Link>
              <span className={ui.muted}>
                {formatDate(i.startsAt)}
                {i.mine === 'enrolled' && ` · ${t.home.enrolled}`}
                {i.mine === 'waitlist' && ` · ${t.home.waitlist}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default { upcoming: UpcomingBlock };
