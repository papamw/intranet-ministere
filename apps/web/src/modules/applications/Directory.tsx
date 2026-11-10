import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import { useOptionalProfile } from '../../core/auth/AuthContext';
import { LOGIN_PATH } from '../../core/auth/RequireAuth';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head, Loadable, OpenIcon, openUrl } from './common';
import s from './applications.module.css';
import type { Application, Domain } from './types';

const t = fr.applications;

/** Fiches d'applications en cartes (EF-50), accès compté (EF-51), guide (EF-52), statut (EF-53). */
export function Directory() {
  const profile = useOptionalProfile();
  const [domain, setDomain] = useState('all');
  const domains = useApi<{ items: Domain[] }>('/applications/domains');
  const apps = useApi<{ items: Application[] }>(
    domain === 'all' ? '/applications' : `/applications?domain=${domain}`,
  );

  return (
    <div className={s.page}>
      <Head title={t.title} subtitle={t.subtitle} />
      <div className={s.chips} role="group" aria-label={t.filterLabel}>
        <button
          type="button"
          className={s.chip}
          aria-pressed={domain === 'all'}
          onClick={() => setDomain('all')}
        >
          {t.all}
        </button>
        {domains.state.status === 'ready' &&
          domains.state.data.items.map((d) => (
            <button
              key={d.id}
              type="button"
              className={s.chip}
              aria-pressed={domain === d.id}
              onClick={() => setDomain(d.id)}
            >
              {d.name}
            </button>
          ))}
      </div>
      <Loadable state={apps.state} reload={apps.reload}>
        {({ items }) =>
          items.length === 0 ? (
            <p className={ui.muted}>{t.empty}</p>
          ) : (
            <ul className={s.cards}>
              {items.map((app) => (
                <li key={app.id}>
                  <AppCard
                    app={app}
                    domainName={
                      domains.state.status === 'ready'
                        ? domains.state.data.items.find((d) => d.id === app.domainId)?.name
                        : undefined
                    }
                    signedIn={!!profile}
                  />
                </li>
              ))}
            </ul>
          )
        }
      </Loadable>
      <section className={s.banner} aria-labelledby="apps-idea-title">
        <div className={s.bannerText}>
          <span id="apps-idea-title" className={s.bannerTitle}>
            {t.banner.title}
          </span>
          <span className={ui.muted}>{t.banner.text}</span>
        </div>
        <Link className={ui.btn} to="/applications/idees">
          {t.banner.cta}
        </Link>
      </section>
    </div>
  );
}

function AppCard({
  app,
  domainName,
  signedIn,
}: {
  app: Application;
  domainName?: string;
  signedIn: boolean;
}) {
  const location = useLocation();
  const maintenance = app.status === 'maintenance';
  return (
    <article className={s.tool} aria-label={app.name}>
      <div className={s.toolHead}>
        <span className={s.abbr} aria-hidden="true">
          {app.abbreviation}
        </span>
        <div>
          <h2 className={s.toolName}>{app.name}</h2>
          {domainName && <span className={ui.pill}>{domainName}</span>}
        </div>
      </div>
      <p className={s.toolDesc}>{app.description}</p>
      <span className={s.meta}>{t.meta(app.service)}</span>
      {app.status !== 'production' && (
        <span>
          <span className={`${s.state} ${maintenance ? s.stateMaintenance : s.stateTest}`}>
            {t.status[app.status]}
          </span>
        </span>
      )}
      <div className={s.toolActions}>
        {maintenance ? (
          <>
            <button type="button" className={ui.btn} disabled aria-describedby={`m-${app.id}`}>
              <OpenIcon />
              {t.open}
            </button>
            <span id={`m-${app.id}`} className={s.disabledNote}>
              {t.maintenanceNote}
            </span>
          </>
        ) : signedIn ? (
          <a
            className={ui.btn}
            href={openUrl(app.id)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${t.openApp(app.name)} ${t.openNewTab}`}
          >
            <OpenIcon />
            {t.open}
          </a>
        ) : (
          <Link className={ui.btnSecondary} to={LOGIN_PATH} state={{ from: location.pathname }}>
            {t.loginToOpen}
          </Link>
        )}
        {app.guideUrl && (
          <a
            className={s.linkButton}
            href={app.guideUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${t.guideOf(app.name)} ${t.openNewTab}`}
          >
            {t.guide}
          </a>
        )}
      </div>
    </article>
  );
}
