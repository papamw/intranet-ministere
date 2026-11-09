import { Link } from 'react-router-dom';
import { formatDate } from '../../core/format';
import type { HomeBlockComponent } from '../../core/home/blockComponents';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { ExtBadge } from './common';
import s from './documents.module.css';
import type { FileSummary } from './types';

const t = fr.documents;

/** « Documents récents » (EF-12) : les 5 derniers documents accessibles à l'utilisateur. */
const RecentDocuments: HomeBlockComponent = ({ data, title }) => {
  const items = (data as { items: FileSummary[] }).items;
  return (
    <section className={ui.card} aria-labelledby="recent-documents-title">
      <div className={`${ui.row} ${ui.spread}`}>
        <h2 id="recent-documents-title" className={ui.cardTitle}>
          {title}
        </h2>
        <Link to="/documents">{t.home.seeAll}</Link>
      </div>
      {items.length === 0 ? (
        <p className={ui.muted}>{t.home.none}</p>
      ) : (
        <ul className={s.blockList}>
          {items.map((f) => (
            <li key={f.id}>
              <Link className={s.blockItem} to={`/documents/fichiers/${f.id}`}>
                <ExtBadge ext={f.extension} />
                <span className={s.nameText}>
                  <span className={s.blockName}>{f.name}</span>
                  <span className={s.small}>
                    {f.space?.name} · {formatDate(f.updatedAt)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default { 'recent-documents': RecentDocuments };
