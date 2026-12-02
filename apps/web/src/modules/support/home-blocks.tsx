import { Link } from 'react-router-dom';
import { formatDate } from '../../core/format';
import type { HomeBlockComponent } from '../../core/home/blockComponents';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './support.module.css';
import type { Status } from './types';

const t = fr.support;

interface MyRequests {
  count: number;
  items: { id: string; reference: string; title: string; status: Status; updatedAt: string }[];
}

/** « Mes demandes en cours » : les demandes ouvertes de l'agent (SUP-07). */
const MyRequestsBlock: HomeBlockComponent = ({ data, title }) => {
  const mine = data as MyRequests | null;
  if (!mine) return null;
  return (
    <section className={ui.card} aria-labelledby="support-home-title">
      <div className={s.homeHead}>
        <h2 id="support-home-title" className={ui.cardTitle}>
          {title}
        </h2>
        <Link to="/support">{t.home.seeAll}</Link>
      </div>
      {mine.items.length === 0 ? (
        <p className={ui.muted}>{t.home.none}</p>
      ) : (
        <>
          <p className={ui.muted}>{t.home.open(mine.count)}</p>
          <ul className={s.homeList}>
            {mine.items.map((r) => (
              <li key={r.id} className={s.homeItem}>
                <Link to={`/support/${r.id}`}>
                  {r.reference} — {r.title}
                </Link>
                <span className={ui.muted}>
                  {t.status[r.status]} · {formatDate(r.updatedAt)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
};

export default { 'my-requests': MyRequestsBlock };
