import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { formatDate, formatSize } from '../../core/format';
import { Checkbox, SelectField, TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head, Loadable } from './common';
import s from './tools.module.css';
import type { Category, Tool, ToolDetail } from './types';

const t = fr.tools.manage;

/** Administration du catalogue (EF-44) : outils, versions déposées, catégories. Réservée à l'administrateur. */
export function Manage() {
  const tools = useApi<{ items: Tool[] }>('/tools');
  const categories = useApi<{ items: Category[] }>('/tools/categories');
  const [editing, setEditing] = useState<Tool | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const reload = () => {
    tools.reload();
    categories.reload();
  };

  return (
    <div className={s.page}>
      <Head title={t.title} subtitle={t.subtitle} />
      {notice && (
        <p role="status" className={ui.success}>
          {notice}
        </p>
      )}
      <Loadable state={categories.state} reload={categories.reload}>
        {(cats) => (
          <>
            {editing ? (
              <ToolForm
                key={editing === 'new' ? 'new' : editing.id}
                tool={editing === 'new' ? null : editing}
                categories={cats.items}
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
                  {t.newTool}
                </button>
              </div>
            )}
            <Loadable state={tools.state} reload={tools.reload}>
              {({ items }) => (
                <ul className={s.list}>
                  {items.map((tool) => (
                    <li key={tool.id}>
                      <ToolRow
                        tool={tool}
                        categories={cats.items}
                        onEdit={() => {
                          setNotice('');
                          setEditing(tool);
                        }}
                        onChanged={reload}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Loadable>
            <CategoriesPanel categories={cats.items} onChanged={reload} />
          </>
        )}
      </Loadable>
    </div>
  );
}

function ToolForm({
  tool,
  categories,
  onSaved,
  onCancel,
}: {
  tool: Tool | null;
  categories: Category[];
  onSaved(): void;
  onCancel(): void;
}) {
  const [name, setName] = useState(tool?.name ?? '');
  const [abbreviation, setAbbreviation] = useState(tool?.abbreviation ?? '');
  const [categoryId, setCategoryId] = useState(tool?.categoryId ?? categories[0]?.id ?? '');
  const [description, setDescription] = useState(tool?.description ?? '');
  const [platforms, setPlatforms] = useState(tool?.platforms.join(', ') ?? 'Windows');
  const [featured, setFeatured] = useState(tool?.featured ?? false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const body = {
      name,
      abbreviation,
      categoryId,
      description,
      platforms: platforms
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean),
      featured,
    };
    try {
      if (tool) await api.patch(`/tools/${tool.id}`, body);
      else await api.post('/tools', body);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={s.formCard} onSubmit={submit} aria-label={tool ? t.edit : t.newTool}>
      <TextField label={t.name} value={name} onChange={setName} required />
      <TextField label={t.abbreviation} value={abbreviation} onChange={setAbbreviation} required />
      <SelectField
        label={t.category}
        value={categoryId}
        onChange={setCategoryId}
        options={categories.map((c) => ({ value: c.id, label: c.name }))}
      />
      <div className={ui.field}>
        <label className={ui.label} htmlFor="tool-description">
          {t.description}
        </label>
        <textarea
          id="tool-description"
          className={ui.input}
          rows={3}
          value={description}
          required
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <TextField label={t.platforms} value={platforms} onChange={setPlatforms} required />
      <Checkbox label={t.featured} checked={featured} onChange={setFeatured} />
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

function ToolRow({
  tool,
  categories,
  onEdit,
  onChanged,
}: {
  tool: Tool;
  categories: Category[];
  onEdit(): void;
  onChanged(): void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const category = categories.find((c) => c.id === tool.categoryId)?.name;

  async function setActive(active: boolean) {
    setError('');
    try {
      await api.patch(`/tools/${tool.id}`, { active });
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }

  return (
    <article className={s.item} aria-label={tool.name}>
      <div className={s.itemHead}>
        <h2 className={s.itemTitle}>
          {tool.name}{' '}
          {!tool.active && <span className={`${s.status} ${s.statusBad}`}>{t.retired}</span>}
        </h2>
        <span className={ui.muted}>
          {[
            category,
            tool.latest ? `v${tool.latest.version}` : null,
            t.downloads(tool.downloads ?? 0),
          ]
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
        <button type="button" className={ui.btnSecondary} onClick={() => setActive(!tool.active)}>
          {tool.active ? t.retire : t.restore}
        </button>
        <button
          type="button"
          className={ui.btnSecondary}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {t.versions}
        </button>
      </div>
      {open && <Versions toolId={tool.id} onChanged={onChanged} />}
    </article>
  );
}

function Versions({ toolId, onChanged }: { toolId: string; onChanged(): void }) {
  const detail = useApi<ToolDetail>(`/tools/${toolId}`);
  const [version, setVersion] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function upload(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const form = new FormData();
      form.append('version', version);
      form.append('file', file);
      await api.upload(`/tools/${toolId}/versions`, form);
      setMessage(t.uploaded(version));
      setVersion('');
      setFile(null);
      detail.reload();
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  async function remove(versionId: string) {
    setError('');
    try {
      await api.delete(`/tools/${toolId}/versions/${versionId}`);
      setMessage(t.versionRemoved);
      detail.reload();
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }

  return (
    <div className={ui.stack}>
      <Loadable state={detail.state} reload={detail.reload}>
        {(d) =>
          d.versions.length === 0 ? (
            <p className={ui.muted}>{t.noVersions}</p>
          ) : (
            <ul className={s.list}>
              {d.versions.map((v) => (
                <li key={v.id} className={s.item}>
                  <div className={s.itemHead}>
                    <strong>
                      {v.version} · {v.name} · {formatSize(v.size)}
                    </strong>
                    <span
                      className={`${s.status} ${v.scanStatus && v.scanStatus !== 'clean' && v.scanStatus !== 'pending' ? s.statusBad : ''}`}
                    >
                      {t.scan[v.scanStatus ?? 'clean']}
                    </span>
                  </div>
                  <span className={ui.muted}>{formatDate(v.publishedAt)}</span>
                  <span className={ui.muted}>
                    {t.fingerprintOf} SHA-256 : <code className={s.hash}>{v.sha256}</code>
                  </span>
                  <div>
                    <button type="button" className={ui.btnSecondary} onClick={() => remove(v.id)}>
                      {t.removeVersion}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </Loadable>
      <form className={s.formCard} onSubmit={upload} aria-label={t.upload}>
        <TextField
          label={t.versionField}
          hint={t.versionHint}
          value={version}
          onChange={setVersion}
          required
        />
        <div className={ui.field}>
          <label className={ui.label} htmlFor={`file-${toolId}`}>
            {t.file}
          </label>
          <input
            id={`file-${toolId}`}
            type="file"
            required
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>
        {error && (
          <p role="alert" className={ui.alert}>
            {error}
          </p>
        )}
        {message && (
          <p role="status" className={ui.success}>
            {message}
          </p>
        )}
        <div>
          <button type="submit" className={ui.btn} disabled={busy || !file}>
            {t.upload}
          </button>
        </div>
      </form>
    </div>
  );
}

function CategoriesPanel({ categories, onChanged }: { categories: Category[]; onChanged(): void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  async function add(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await api.post('/tools/categories', { name });
      setName('');
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }
  async function remove(id: string) {
    setError('');
    try {
      await api.delete(`/tools/categories/${id}`);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }

  return (
    <section className={s.section} aria-labelledby="tools-categories">
      <h2 id="tools-categories" className={s.sectionTitle}>
        {t.categories}
      </h2>
      <ul className={s.list}>
        {categories.map((c) => (
          <li key={c.id} className={s.item}>
            <div className={s.itemHead}>
              <strong>{c.name}</strong>
              <span className={ui.muted}>{t.toolsCount(c.tools)}</span>
            </div>
            <div>
              <button
                type="button"
                className={ui.btnSecondary}
                aria-label={`${t.deleteCategory} ${c.name}`}
                onClick={() => remove(c.id)}
              >
                {t.deleteCategory}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <form className={s.formCard} onSubmit={add}>
        <TextField label={t.categoryName} value={name} onChange={setName} required />
        {error && (
          <p role="alert" className={ui.alert}>
            {error}
          </p>
        )}
        <div>
          <button type="submit" className={ui.btn}>
            {t.addCategory}
          </button>
        </div>
      </form>
    </section>
  );
}
