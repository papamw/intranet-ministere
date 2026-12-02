import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { Checkbox, TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import type { Category } from './types';

const t = fr.news.categoriesPage;

function CategoryForm({
  category,
  onDone,
  onCancel,
}: {
  category?: Category;
  onDone(message: string): void;
  onCancel(): void;
}) {
  const [name, setName] = useState(category?.name ?? '');
  const [order, setOrder] = useState(String(category?.sortOrder ?? 100));
  const [numbered, setNumbered] = useState(category?.numbered ?? false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const body = { name: name.trim(), sortOrder: Number(order) || 0, numbered };
      if (category) await api.patch(`/news/categories/${category.id}`, body);
      else await api.post('/news/categories', body);
      onDone(t.saved);
    } catch (err) {
      setError(
        err instanceof ApiError ? (err.fieldErrors[0]?.message ?? err.message) : fr.errors.generic,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className={ui.card}
      onSubmit={submit}
      noValidate
      aria-label={category ? category.name : t.add}
    >
      <h2 className={ui.cardTitle}>{category ? category.name : t.add}</h2>
      <div role="alert">{error && <p className={ui.alert}>{error}</p>}</div>
      <div className={ui.grid}>
        <TextField label={t.name} value={name} onChange={setName} />
        <TextField label={t.order} type="number" value={order} onChange={setOrder} />
      </div>
      <Checkbox label={t.numbered} checked={numbered} onChange={setNumbered} />
      <div className={ui.row}>
        <button type="submit" className={ui.btn} disabled={busy}>
          {t.save}
        </button>
        <button type="button" className={ui.btnSecondary} onClick={onCancel}>
          {fr.news.actions.cancel}
        </button>
      </div>
    </form>
  );
}

/** Gestion des catégories d'actualités par l'administrateur (EF-20). */
export function CategoriesPage() {
  const categories = useApi<{ items: Category[] }>('/news/categories');
  const [panel, setPanel] = useState<
    { mode: 'create' } | { mode: 'edit'; category: Category } | null
  >(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  async function remove(c: Category) {
    try {
      await api.delete(`/news/categories/${c.id}`);
      setConfirm(null);
      setError(undefined);
      setMessage(t.deleted);
      categories.reload();
    } catch (e) {
      setConfirm(null);
      setMessage(undefined);
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    }
  }

  return (
    <>
      <Head title={t.title} subtitle={t.subtitle}>
        <button type="button" className={ui.btn} onClick={() => setPanel({ mode: 'create' })}>
          {t.add}
        </button>
      </Head>
      <div role="status">{message && <p className={ui.success}>{message}</p>}</div>
      <div role="alert">{error && <p className={ui.alert}>{error}</p>}</div>
      {panel && (
        <CategoryForm
          key={panel.mode === 'edit' ? panel.category.id : 'create'}
          category={panel.mode === 'edit' ? panel.category : undefined}
          onCancel={() => setPanel(null)}
          onDone={(m) => {
            setMessage(m);
            setError(undefined);
            setPanel(null);
            categories.reload();
          }}
        />
      )}
      <Loadable state={categories.state} reload={categories.reload}>
        {({ items }) => (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <caption>{t.table}</caption>
              <thead>
                <tr>
                  <th scope="col">{t.name}</th>
                  <th scope="col">{t.order}</th>
                  <th scope="col">{t.numbered}</th>
                  <th scope="col">{t.posts}</th>
                  <th scope="col">{fr.admin.users.actions}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td>{c.sortOrder}</td>
                    <td>{c.numbered ? fr.admin.common.yes : fr.admin.common.none}</td>
                    <td>{c.posts ?? 0}</td>
                    <td>
                      <div className={ui.row}>
                        <button
                          type="button"
                          className={ui.btnSecondary}
                          aria-label={`${fr.admin.users.edit} : ${c.name}`}
                          onClick={() => setPanel({ mode: 'edit', category: c })}
                        >
                          {fr.admin.users.edit}
                        </button>
                        {confirm === c.id ? (
                          <>
                            <button type="button" className={ui.btn} onClick={() => void remove(c)}>
                              {t.confirmDelete}
                            </button>
                            <button
                              type="button"
                              className={ui.btnSecondary}
                              onClick={() => setConfirm(null)}
                            >
                              {fr.news.actions.cancel}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className={ui.btnSecondary}
                            aria-label={`${t.delete} : ${c.name}`}
                            disabled={(c.posts ?? 0) > 0}
                            aria-describedby={(c.posts ?? 0) > 0 ? `in-use-${c.id}` : undefined}
                            onClick={() => setConfirm(c.id)}
                          >
                            {t.delete}
                          </button>
                        )}
                        {(c.posts ?? 0) > 0 && (
                          <span id={`in-use-${c.id}`} className={ui.muted}>
                            {t.inUse}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Loadable>
    </>
  );
}
