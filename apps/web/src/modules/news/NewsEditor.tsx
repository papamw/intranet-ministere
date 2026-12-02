import { lazy, Suspense, useId, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { SelectField, TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { AttachmentsField } from './AttachmentsField';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './news.module.css';
import type { Category, PostDetail } from './types';

// L'éditeur (ProseMirror) n'est téléchargé que sur cette page.
const RichTextEditor = lazy(() => import('./RichTextEditor'));
const t = fr.news.editor;

type Errors = Partial<Record<'title' | 'body' | 'categoryId' | 'expiresAt' | 'form', string>>;

function Form({ post, categories }: { post?: PostDetail; categories: Category[] }) {
  const navigate = useNavigate();
  const bodyId = useId();
  const [title, setTitle] = useState(post?.title ?? '');
  const [body, setBody] = useState(post?.body ?? '');
  const [categoryId, setCategoryId] = useState(post?.category?.id ?? categories[0]?.id ?? '');
  const [expiresAt, setExpiresAt] = useState(post?.expiresAt ? post.expiresAt.slice(0, 10) : '');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const category = categories.find((c) => c.id === categoryId);

  async function save(submit: boolean) {
    const found: Errors = {};
    if (title.trim().length < 3) found.title = t.required;
    if (!body.trim()) found.body = t.required;
    if (!categoryId) found.categoryId = t.required;
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      const payload = {
        title: title.trim(),
        body,
        categoryId,
        expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59`).toISOString() : null,
      };
      const saved = post
        ? await api.patch<PostDetail>(`/news/${post.id}`, payload)
        : await api.post<PostDetail>('/news', payload);
      if (submit) await api.post(`/news/${saved.id}/submit`);
      navigate(`/actualites/${saved.id}`, {
        replace: true,
        state: { message: submit ? fr.news.actions.done.submitted : t.saved },
      });
    } catch (e) {
      if (e instanceof ApiError) {
        const next: Errors = {};
        for (const f of e.fieldErrors) next[f.field as keyof Errors] = f.message;
        if (!Object.keys(next).length) next.form = e.message;
        setErrors(next);
      } else setErrors({ form: fr.errors.generic });
    } finally {
      setBusy(false);
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void save(false);
  };

  return (
    <form className={ui.form} onSubmit={onSubmit} noValidate>
      <div role="alert">{errors.form && <p className={ui.alert}>{errors.form}</p>}</div>
      <TextField
        label={t.titleField}
        value={title}
        onChange={setTitle}
        error={errors.title}
        autoComplete="off"
      />
      <div className={ui.grid}>
        <SelectField
          label={t.category}
          value={categoryId}
          onChange={setCategoryId}
          options={categories.map((c) => ({ value: c.id, label: c.name }))}
          error={errors.categoryId}
          hint={category?.numbered ? t.numberedHint : undefined}
        />
        <TextField
          label={t.expiresAt}
          type="date"
          value={expiresAt}
          onChange={setExpiresAt}
          hint={t.expiresHint}
          error={errors.expiresAt}
        />
      </div>
      <div className={ui.field}>
        <label className={ui.label} htmlFor={bodyId}>
          {t.body}
        </label>
        <Suspense fallback={<p role="status">{fr.loading}</p>}>
          <RichTextEditor
            id={bodyId}
            value={body}
            label={t.bodyLabel}
            onChange={setBody}
            error={errors.body}
          />
        </Suspense>
      </div>
      <AttachmentsField postId={post?.id} initial={post} />
      <div className={ui.row}>
        <button type="submit" className={ui.btnSecondary} disabled={busy}>
          {busy ? t.saving : t.saveDraft}
        </button>
        <button type="button" className={ui.btn} disabled={busy} onClick={() => void save(true)}>
          {t.saveSubmit}
        </button>
        <button
          type="button"
          className={ui.btnSecondary}
          onClick={() => navigate(post ? `/actualites/${post.id}` : '/actualites')}
        >
          {fr.news.actions.cancel}
        </button>
      </div>
    </form>
  );
}

/** Création ou modification d'une publication (EF-22) : titre, catégorie, texte riche, date de fin. */
export function NewsEditor() {
  const { id } = useParams();
  const categories = useApi<{ items: Category[] }>('/news/categories');
  const post = useApi<PostDetail>(id ? `/news/${id}` : null);

  return (
    <>
      <Head title={id ? t.editTitle : t.createTitle} subtitle={t.subtitle} />
      <section className={s.panel}>
        <Loadable state={categories.state} reload={categories.reload}>
          {(c) =>
            id ? (
              <Loadable state={post.state} reload={post.reload}>
                {(p) => <Form key={p.id} post={p} categories={c.items} />}
              </Loadable>
            ) : (
              <Form categories={c.items} />
            )
          }
        </Loadable>
      </section>
    </>
  );
}
