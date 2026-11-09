import { Suspense, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import { useOptionalProfile } from '../../core/auth/AuthContext';
import { formatLongDate } from '../../core/format';
import { homeBlockComponent } from '../../core/home/blockComponents';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './home.module.css';

interface HomeBlock {
  id: string;
  module: string;
  title: string;
  order: number;
  column: 'main' | 'side';
  data?: unknown;
  error?: boolean;
}
interface HomeData {
  greeting: { firstName: string | null };
  actions: { id: string; label: string; route: string }[];
  quickLinks: { id: string; name: string; description: string | null; route: string }[];
  blocks: HomeBlock[];
}

const t = fr.home;

function Block({ block }: { block: HomeBlock }) {
  const blockId = block.id.slice(block.module.length + 1);
  const Component = homeBlockComponent(block.module, blockId);
  if (block.error) {
    return (
      <section className={ui.card} aria-label={block.title}>
        <h2 className={ui.cardTitle}>{block.title}</h2>
        <p className={ui.alert} role="alert">
          {t.blockError}
        </p>
      </section>
    );
  }
  if (!Component) return null;
  return (
    <Suspense fallback={<div className={s.skeleton} aria-hidden="true" />}>
      <Component data={block.data} title={block.title} />
    </Suspense>
  );
}

/** Page d'accueil (EF-10 à EF-14), chargée à la demande : salutation, annonce à la une, accès rapides, blocs des modules actifs. */
export default function HomePage() {
  const profileName = useOptionalProfile()?.firstName ?? null;
  const home = useApi<HomeData>('/home');

  useEffect(() => {
    document.title = `Accueil — ${fr.appName}`;
  }, []);

  if (home.state.status === 'loading') return <p role="status">{fr.loading}</p>;
  if (home.state.status === 'error') {
    return (
      <div role="alert" className={ui.stack}>
        <p className={ui.alert}>{t.loadError}</p>
        <div>
          <button type="button" className={ui.btnSecondary} onClick={home.reload}>
            {fr.nav.retry}
          </button>
        </div>
      </div>
    );
  }

  const { greeting, actions, quickLinks, blocks } = home.state.data;
  // Les blocs d'ordre inférieur à 10 (« À la une ») s'affichent au-dessus des accès rapides.
  const top = blocks.filter((b) => b.order < 10);
  const main = blocks.filter((b) => b.order >= 10 && b.column === 'main');
  const side = blocks.filter((b) => b.order >= 10 && b.column === 'side');

  return (
    <>
      <div className={s.head}>
        <div className={s.titles}>
          <h1 className={s.title}>
            {greeting.firstName || profileName
              ? t.greeting((greeting.firstName || profileName)!)
              : t.welcome}
          </h1>
          <p className={s.subtitle}>
            {formatLongDate()} · {t.tagline}
          </p>
        </div>
        {actions.length > 0 && (
          <div className={s.actions}>
            {actions.map((a) => (
              <Link key={a.id} className={ui.btn} to={a.route}>
                {a.label}
              </Link>
            ))}
          </div>
        )}
      </div>

      {top.map((b) => (
        <Block key={b.id} block={b} />
      ))}

      {quickLinks.length > 0 && (
        <section className={s.section} aria-labelledby="quick-links-title">
          <h2 id="quick-links-title" className={s.h2}>
            {t.quickLinks}
          </h2>
          <ul className={s.links}>
            {quickLinks.map((l) => (
              <li key={l.id}>
                <Link className={s.link} to={l.route}>
                  <span className={s.glyph} aria-hidden="true">
                    {l.name.charAt(0)}
                  </span>
                  <span className={s.linkName}>{l.name}</span>
                  {l.description && <span className={s.linkDesc}>{l.description}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(main.length > 0 || side.length > 0) && (
        <div className={s.columns}>
          <div className={`${s.col} ${s.colMain}`}>
            {main.map((b) => (
              <Block key={b.id} block={b} />
            ))}
          </div>
          <div className={`${s.col} ${s.colSide}`}>
            {side.map((b) => (
              <Block key={b.id} block={b} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}
