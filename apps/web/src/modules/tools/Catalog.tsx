import { useId, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import { useOptionalProfile } from '../../core/auth/AuthContext';
import { LOGIN_PATH } from '../../core/auth/RequireAuth';
import { formatSize } from '../../core/format';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { DownloadIcon, downloadUrl, Head, Loadable } from './common';
import s from './tools.module.css';
import type { Category, Tool } from './types';

const t = fr.tools;

/** Catalogue d'outils en cartes (EF-40), pack recommandé (EF-43), téléchargement (EF-41), empreinte (EF-42). */
export function Catalog() {
  const profile = useOptionalProfile();
  const [category, setCategory] = useState<string>('all');
  const categories = useApi<{ items: Category[] }>('/tools/categories');
  const tools = useApi<{ items: Tool[] }>(
    category === 'all' ? '/tools' : `/tools?category=${category}`,
  );

  return (
    <div className={s.page}>
      <Head title={t.title} subtitle={t.subtitle} />
      <Loadable state={tools.state} reload={tools.reload}>
        {({ items }) => {
          const pack = items.find((x) => x.featured && x.active && x.latest);
          const list = items.filter((x) => x.id !== pack?.id || category !== 'all');
          return (
            <>
              {pack && category === 'all' && <Pack tool={pack} signedIn={!!profile} />}
              <div className={s.chips} role="group" aria-label={t.filterLabel}>
                <button
                  type="button"
                  className={s.chip}
                  aria-pressed={category === 'all'}
                  onClick={() => setCategory('all')}
                >
                  {t.all}
                </button>
                {categories.state.status === 'ready' &&
                  categories.state.data.items.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={s.chip}
                      aria-pressed={category === c.id}
                      onClick={() => setCategory(c.id)}
                    >
                      {c.name}
                    </button>
                  ))}
              </div>
              {list.length === 0 ? (
                <p className={ui.muted}>{t.empty}</p>
              ) : (
                <ul className={s.cards}>
                  {list.map((tool) => (
                    <li key={tool.id}>
                      <ToolCard
                        tool={tool}
                        categoryName={
                          categories.state.status === 'ready'
                            ? categories.state.data.items.find((c) => c.id === tool.categoryId)
                                ?.name
                            : undefined
                        }
                        signedIn={!!profile}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </Loadable>
      <section className={s.banner} aria-labelledby="tools-request-title">
        <div className={s.bannerText}>
          <span id="tools-request-title" className={s.bannerTitle}>
            {t.requestBanner.title}
          </span>
          <span className={ui.muted}>{t.requestBanner.text}</span>
        </div>
        <Link className={ui.btn} to="/outils/demandes">
          {t.requestBanner.cta}
        </Link>
      </section>
    </div>
  );
}

function SignInLink({ label }: { label: string }) {
  const location = useLocation();
  return (
    <Link className={ui.btnSecondary} to={LOGIN_PATH} state={{ from: location.pathname }}>
      {label}
    </Link>
  );
}

function Pack({ tool, signedIn }: { tool: Tool; signedIn: boolean }) {
  return (
    <section className={s.pack} aria-labelledby="tools-pack-title">
      <div className={s.packText}>
        <span className={s.packBadge}>{t.packBadge.toUpperCase()}</span>
        <h2 id="tools-pack-title" className={s.packTitle}>
          {tool.name}
        </h2>
        <p className={s.packDesc}>{tool.description}</p>
      </div>
      {signedIn ? (
        <a className={`${ui.btnSecondary} ${s.packButton}`} href={downloadUrl(tool.id)}>
          {t.packDownload}
        </a>
      ) : (
        <SignInLink label={t.loginToDownload} />
      )}
    </section>
  );
}

function ToolCard({
  tool,
  categoryName,
  signedIn,
}: {
  tool: Tool;
  categoryName?: string;
  signedIn: boolean;
}) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const v = tool.latest;
  return (
    <article className={s.tool} aria-label={tool.name}>
      <div className={s.toolHead}>
        <span className={s.abbr} aria-hidden="true">
          {tool.abbreviation}
        </span>
        <div>
          <h2 className={s.toolName}>{tool.name}</h2>
          {categoryName && <span className={ui.pill}>{categoryName}</span>}
        </div>
      </div>
      <p className={s.toolDesc}>{tool.description}</p>
      <span className={s.meta}>
        {v
          ? t.meta(tool.platforms.join(', '), v.version, formatSize(v.size))
          : `${tool.platforms.join(', ')} · ${t.noVersion}`}
      </span>
      <div className={s.toolActions}>
        {v &&
          (signedIn ? (
            <a
              className={ui.btn}
              href={downloadUrl(tool.id)}
              aria-label={t.downloadTool(tool.name)}
            >
              <DownloadIcon />
              {t.download}
            </a>
          ) : (
            <SignInLink label={t.loginToDownload} />
          ))}
        {v && (
          <button
            type="button"
            className={s.linkButton}
            aria-expanded={open}
            aria-controls={panel}
            onClick={() => setOpen(!open)}
          >
            {open ? t.fingerprint.hide : t.fingerprint.link}
          </button>
        )}
      </div>
      {v && open && (
        <div
          id={panel}
          className={s.fingerprint}
          role="region"
          aria-label={t.fingerprint.title(tool.name)}
        >
          <span>{t.fingerprint.intro}</span>
          <code className={s.hash}>{v.sha256}</code>
          <span>{t.fingerprint.windows}</span>
          <pre className={s.command}>{`certutil -hashfile ${v.name} SHA256`}</pre>
          <span>{t.fingerprint.linux}</span>
          <pre className={s.command}>{`sha256sum ${v.name}`}</pre>
        </div>
      )}
    </article>
  );
}
