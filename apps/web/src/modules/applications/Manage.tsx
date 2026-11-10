import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { Checkbox, SelectField, TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head, Loadable } from './common';
import s from './applications.module.css';
import type { AppStatus, Application, Domain } from './types';

const t = fr.applications.manage;
const STATUSES: AppStatus[] = ['production', 'test', 'maintenance'];

/** Administration des fiches (EF-54) et des domaines (EF-50). Réservée à l'administrateur. */
export function Manage() {
  const apps = useApi<{ items: Application[] }>('/applications');
  const domains = useApi<{ items: Domain[] }>('/applications/domains');
  const [editing, setEditing] = useState<Application | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const reload = () => {
    apps.reload();
    domains.reload();
  };

  return (
    <div className={s.page}>
      <Head title={t.title} subtitle={t.subtitle} />
      {notice && (
        <p role="status" className={ui.success}>
          {notice}
        </p>
      )}
      <Loadable state={domains.state} reload={domains.reload}>
        {(doms) => (
          <>
            {editing ? (
              <AppForm
                key={editing === 'new' ? 'new' : editing.id}
                app={editing === 'new' ? null : editing}
                domains={doms.items}
                onCancel={() => setEditing(null)}
                onSaved={() => {
                  setEditing(null);
                  setNotice(t.saved);
                  reload();
                }}
              />
            ) : (
              <div>
                <button type="button" className={ui.btn} onClick={() => setEditing('new')}>
                  {t.newApp}
                </button>
              </div>
            )}
            <Loadable state={apps.state} reload={apps.reload}>
              {({ items }) => (
                <ul className={s.list}>
                  {items.map((app) => (
                    <li key={app.id}>
                      <AppRow
                        app={app}
                        domain={doms.items.find((d) => d.id === app.domainId)?.name}
                        onEdit={() => {
                          setNotice('');
                          setEditing(app);
                        }}
                        onChanged={reload}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Loadable>
            <DomainsPanel domains={doms.items} onChanged={reload} />
          </>
        )}
      </Loadable>
    </div>
  );
}

function AppForm({
  app,
  domains,
  onSaved,
  onCancel,
}: {
  app: Application | null;
  domains: Domain[];
  onSaved(): void;
  onCancel(): void;
}) {
  const [name, setName] = useState(app?.name ?? '');
  const [abbreviation, setAbbreviation] = useState(app?.abbreviation ?? '');
  const [domainId, setDomainId] = useState(app?.domainId ?? domains[0]?.id ?? '');
  const [description, setDescription] = useState(app?.description ?? '');
  const [service, setService] = useState(app?.service ?? '');
  const [url, setUrl] = useState(app?.url ?? '');
  const [guideUrl, setGuideUrl] = useState(app?.guideUrl ?? '');
  const [status, setStatus] = useState<string>(app?.status ?? 'production');
  const [sortOrder, setSortOrder] = useState(String(app?.sortOrder ?? 100));
  const [visible, setVisible] = useState(app?.visible ?? true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const body = {
      name,
      abbreviation,
      domainId,
      description,
      service,
      url,
      guideUrl: guideUrl.trim() || null,
      status,
      sortOrder: Number(sortOrder) || 0,
      visible,
    };
    try {
      if (app) await api.patch(`/applications/${app.id}`, body);
      else await api.post('/applications', body);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={s.formCard} onSubmit={submit} aria-label={app ? t.edit : t.newApp}>
      <TextField label={t.name} value={name} onChange={setName} required />
      <TextField label={t.abbreviation} value={abbreviation} onChange={setAbbreviation} required />
      <SelectField
        label={t.domain}
        value={domainId}
        onChange={setDomainId}
        options={domains.map((d) => ({ value: d.id, label: d.name }))}
      />
      <div className={ui.field}>
        <label className={ui.label} htmlFor="app-description">
          {t.description}
        </label>
        <textarea
          id="app-description"
          className={ui.input}
          rows={3}
          value={description}
          required
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <TextField label={t.service} value={service} onChange={setService} required />
      <TextField label={t.url} hint={t.urlHint} value={url} onChange={setUrl} type="url" required />
      <TextField label={t.guideUrl} value={guideUrl} onChange={setGuideUrl} type="url" />
      <SelectField
        label={t.status}
        value={status}
        onChange={setStatus}
        options={STATUSES.map((value) => ({ value, label: fr.applications.status[value] }))}
      />
      <TextField label={t.order} value={sortOrder} onChange={setSortOrder} type="number" />
      <Checkbox label={t.visible} checked={visible} onChange={setVisible} />
      {error && (
        <p role="alert" className={ui.alert}>
          {error}
        </p>
      )}
      <div className={ui.row}>
        <button type="submit" className={ui.btn} disabled={busy}>
          {t.save}
        </button>
        <button type="button" className={ui.btnSecondary} onClick={onCancel}>
          {t.cancel}
        </button>
      </div>
    </form>
  );
}

function AppRow({
  app,
  domain,
  onEdit,
  onChanged,
}: {
  app: Application;
  domain?: string;
  onEdit(): void;
  onChanged(): void;
}) {
  const [error, setError] = useState('');

  async function setVisible(visible: boolean) {
    setError('');
    try {
      await api.patch(`/applications/${app.id}`, { visible });
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }

  return (
    <article className={s.item} aria-label={app.name}>
      <div className={s.itemHead}>
        <h2 className={s.itemTitle}>
          {app.name}{' '}
          {!app.visible && <span className={`${s.status} ${s.statusBad}`}>{t.hidden}</span>}
        </h2>
        <span className={ui.muted}>
          {[domain, fr.applications.status[app.status], t.clicks(app.clicks ?? 0)]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      {error && (
        <p role="alert" className={ui.alert}>
          {error}
        </p>
      )}
      <div className={ui.row}>
        <button type="button" className={ui.btnSecondary} onClick={onEdit}>
          {t.edit}
        </button>
        <button type="button" className={ui.btnSecondary} onClick={() => setVisible(!app.visible)}>
          {app.visible ? t.hide : t.show}
        </button>
      </div>
    </article>
  );
}

function DomainsPanel({ domains, onChanged }: { domains: Domain[]; onChanged(): void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  async function add(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await api.post('/applications/domains', { name });
      setName('');
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }
  async function remove(id: string) {
    setError('');
    try {
      await api.delete(`/applications/domains/${id}`);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }

  return (
    <section className={s.section} aria-labelledby="apps-domains">
      <h2 id="apps-domains" className={s.sectionTitle}>
        {t.domains}
      </h2>
      <ul className={s.list}>
        {domains.map((d) => (
          <li key={d.id} className={s.item}>
            <div className={s.itemHead}>
              <strong>{d.name}</strong>
              <span className={ui.muted}>{t.appsCount(d.applications)}</span>
            </div>
            <div>
              <button
                type="button"
                className={ui.btnSecondary}
                aria-label={`${t.deleteDomain} ${d.name}`}
                onClick={() => remove(d.id)}
              >
                {t.deleteDomain}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <form className={s.formCard} onSubmit={add}>
        <TextField label={t.domainName} value={name} onChange={setName} required />
        {error && (
          <p role="alert" className={ui.alert}>
            {error}
          </p>
        )}
        <div>
          <button type="submit" className={ui.btn}>
            {t.addDomain}
          </button>
        </div>
      </form>
    </section>
  );
}
