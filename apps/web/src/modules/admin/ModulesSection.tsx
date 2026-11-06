import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { useReloadMenu } from '../../core/nav/MenuContext';
import { CheckGroup, Checkbox } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './admin.module.css';
import { Loadable } from './Loadable';
import { SectionHead } from './SectionHead';
import { ROLE_ORDER, type ModuleState, type Role } from './types';

const t = fr.admin.modules;

function ModuleCard({
  module,
  roles,
  onChanged,
  onMessage,
  onError,
}: {
  module: ModuleState;
  roles: Role[];
  onChanged(next: ModuleState): void;
  onMessage(message: string): void;
  onError(message: string): void;
}) {
  const reloadMenu = useReloadMenu();
  const [configuring, setConfiguring] = useState(false);
  const [audience, setAudience] = useState(module.audience);
  const [busy, setBusy] = useState(false);
  const helpId = useId();

  const locked = module.core || module.comingSoon || !module.installed;
  const lockReason = module.core
    ? t.coreLocked
    : module.comingSoon
      ? t.comingSoon
      : !module.installed
        ? t.notInstalled
        : undefined;
  const audienceLabel = module.audience.length
    ? module.audience
        .map((c) => fr.admin.roleNames[c as keyof typeof fr.admin.roleNames] ?? c)
        .join(', ')
    : t.everyone;

  async function toggle(enabled: boolean) {
    setBusy(true);
    try {
      const next = await api.patch<ModuleState>(`/admin/modules/${module.id}`, { enabled });
      onChanged(next);
      onMessage(t.toggled(module.name, next.enabled));
      reloadMenu(); // l'onglet apparaît ou disparaît sans recharger la page (EF-60)
    } catch (e) {
      onError(e instanceof ApiError ? e.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  async function saveAudience() {
    setBusy(true);
    try {
      const next = await api.patch<ModuleState>(`/admin/modules/${module.id}`, { audience });
      onChanged(next);
      onMessage(t.audienceSaved(module.name));
      setConfiguring(false);
      reloadMenu();
    } catch (e) {
      onError(e instanceof ApiError ? e.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={s.moduleCard}>
      <article aria-labelledby={`${module.id}-name`}>
        <div className={s.moduleTop}>
          <div className={s.moduleInfo}>
            <div className={s.moduleName}>
              <h3 id={`${module.id}-name`} className={s.h3}>
                {module.name}
              </h3>
              <span className={ui.pill}>v{module.version}</span>
            </div>
            {module.description && <span className={s.moduleDesc}>{module.description}</span>}
            <span className={ui.muted}>
              {t.visibleBy} : {audienceLabel}
            </span>
          </div>
          <div className={ui.row}>
            <Checkbox
              label={t.enabled}
              checked={module.enabled}
              disabled={locked || busy}
              describedBy={lockReason ? helpId : undefined}
              onChange={(checked) => void toggle(checked)}
            />
            <button
              type="button"
              className={ui.btnSecondary}
              aria-expanded={configuring}
              aria-label={`${t.configure} ${module.name}`}
              disabled={!module.installed}
              onClick={() => {
                setAudience(module.audience);
                setConfiguring((c) => !c);
              }}
            >
              {t.configure}
            </button>
          </div>
        </div>
        {lockReason && (
          <span id={helpId} className={ui.muted}>
            {lockReason}
          </span>
        )}
        {configuring && (
          <div className={`${ui.stack} ${s.topGap}`}>
            <CheckGroup
              legend={`${t.configureTitle} — ${module.name}`}
              hint={`${t.configureHelp} ${t.adminsAlways}`}
            >
              {roles.map((r) => (
                <Checkbox
                  key={r.code}
                  light
                  label={r.name}
                  checked={audience.includes(r.code)}
                  onChange={(on) =>
                    setAudience((a) => (on ? [...a, r.code] : a.filter((c) => c !== r.code)))
                  }
                />
              ))}
            </CheckGroup>
            <div className={ui.row}>
              <button
                type="button"
                className={ui.btn}
                disabled={busy}
                onClick={() => void saveAudience()}
              >
                {busy ? fr.admin.common.saving : fr.admin.common.save}
              </button>
              <button
                type="button"
                className={ui.btnSecondary}
                onClick={() => setConfiguring(false)}
              >
                {fr.admin.common.cancel}
              </button>
            </div>
          </div>
        )}
      </article>
    </li>
  );
}

export function ModulesSection() {
  const modules = useApi<{ items: ModuleState[] }>('/admin/modules');
  const roles = useApi<{ items: Role[] }>('/admin/roles');
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [showAdd, setShowAdd] = useState(false);

  const orderedRoles = (items: Role[]) =>
    [...items].sort(
      (a, b) => ROLE_ORDER.indexOf(b.code as never) - ROLE_ORDER.indexOf(a.code as never),
    );

  return (
    <>
      <SectionHead title={t.title} subtitle={t.subtitle}>
        <button
          type="button"
          className={ui.btn}
          aria-expanded={showAdd}
          onClick={() => setShowAdd((v) => !v)}
        >
          {t.add}
        </button>
      </SectionHead>

      {showAdd && (
        <section className={ui.card} aria-label={t.addTitle}>
          <h2 className={ui.cardTitle}>{t.addTitle}</h2>
          <p className={s.lead}>{t.addHelp}</p>
          <code className={s.code}>
            npm run new:module &lt;identifiant&gt; &quot;Nom affiché&quot;
          </code>
        </section>
      )}

      <div role="status">{message && <p className={ui.success}>{message}</p>}</div>
      <div role="alert">{error && <p className={ui.alert}>{error}</p>}</div>

      <Loadable state={modules.state} reload={modules.reload}>
        {({ items }) => (
          <>
            <section className={ui.card} aria-labelledby="architecture-title">
              <h2 id="architecture-title" className={ui.cardTitle}>
                {t.architecture}
              </h2>
              <ul className={s.chips} aria-label={t.architectureLabel}>
                {items
                  .filter((m) => m.installed && !m.core)
                  .map((m) => (
                    <li key={m.id} className={`${s.chip} ${m.enabled ? '' : s.chipOff}`}>
                      {m.name}
                      {m.enabled ? '' : ` (${t.inactive})`}
                    </li>
                  ))}
                <li className={`${s.chip} ${s.chipOff}`}>{t.future}</li>
              </ul>
              <div className={s.coreBlock}>
                <strong>{t.core}</strong>
                <span>{t.coreText}</span>
              </div>
            </section>

            <div className={s.split}>
              <section className={s.main} aria-labelledby="installed-title">
                <h2 id="installed-title" className={ui.cardTitle}>
                  {t.installed}
                </h2>
                <ul className={s.list}>
                  {items
                    .filter((m) => m.installed || m.enabled)
                    .map((m) => (
                      <ModuleCard
                        key={m.id}
                        module={m}
                        roles={
                          roles.state.status === 'ready' ? orderedRoles(roles.state.data.items) : []
                        }
                        onChanged={(next) => {
                          modules.setData((d) => ({
                            items: d.items.map((x) => (x.id === next.id ? next : x)),
                          }));
                          setError(undefined);
                        }}
                        onMessage={(msg) => {
                          setMessage(msg);
                          setError(undefined);
                        }}
                        onError={(msg) => {
                          setError(msg);
                          setMessage(undefined);
                        }}
                      />
                    ))}
                </ul>
              </section>

              <section className={`${ui.card} ${s.side}`} aria-labelledby="roles-title">
                <h2 id="roles-title" className={ui.cardTitle}>
                  {t.roles}
                </h2>
                <Loadable state={roles.state} reload={roles.reload}>
                  {(r) => (
                    <div>
                      {orderedRoles(r.items).map((role) => (
                        <div key={role.code} className={s.roleRow}>
                          <span className={s.roleName}>{role.name}</span>
                          <span className={ui.muted}>{role.description}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Loadable>
                <div>
                  <Link className={ui.btn} to="/admin/roles">
                    {t.manageRoles}
                  </Link>
                </div>
              </section>
            </div>
          </>
        )}
      </Loadable>
    </>
  );
}
