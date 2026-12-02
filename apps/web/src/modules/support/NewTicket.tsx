import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, api } from '../../core/api/client';
import { SelectField, TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import type { Category, TicketDetail, Urgency } from './types';

const t = fr.support;
const CATEGORIES = Object.keys(t.category) as Category[];
const URGENCIES = Object.keys(t.urgency) as Urgency[];

/** Création d'une demande, avec ses pièces jointes éventuelles (envoyées une à une après la demande). */
export function NewTicket() {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category>('workstation');
  const [urgency, setUrgency] = useState<Urgency>('normal');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (title.trim().length < 3) found.title = t.form.required;
    if (description.trim().length < 5) found.description = t.form.required;
    setFieldErrors(found);
    setError('');
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const created = await api.post<TicketDetail>('/support/tickets', {
        title,
        category,
        urgency,
        description,
      });
      for (const f of files) {
        const form = new FormData();
        form.append('file', f);
        await api.upload(`/support/tickets/${created.id}/attachments`, form);
      }
      navigate(`/support/${created.id}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        const next: Record<string, string> = {};
        for (const f of err.fieldErrors) next[f.field] = f.message;
        setFieldErrors(next);
        if (!Object.keys(next).length) setError(err.message);
      } else setError(fr.errors.generic);
      setBusy(false);
    }
  }

  return (
    <>
      <Head title={t.form.title} subtitle={t.form.subtitle} />
      <form className={ui.card} onSubmit={submit} noValidate aria-label={t.form.title}>
        <TextField
          label={t.form.subject}
          value={title}
          onChange={setTitle}
          error={fieldErrors.title}
          required
        />
        <SelectField
          label={t.form.category}
          value={category}
          onChange={(v) => setCategory(v as Category)}
          options={CATEGORIES.map((c) => ({ value: c, label: t.category[c] }))}
        />
        <SelectField
          label={t.form.urgency}
          value={urgency}
          onChange={(v) => setUrgency(v as Urgency)}
          options={URGENCIES.map((u) => ({ value: u, label: t.urgency[u] }))}
        />
        <div className={ui.field}>
          <label className={ui.label} htmlFor="support-description">
            {t.form.description}
          </label>
          <textarea
            id="support-description"
            className={ui.input}
            rows={6}
            value={description}
            required
            aria-invalid={fieldErrors.description ? true : undefined}
            aria-describedby="support-description-hint"
            onChange={(e) => setDescription(e.target.value)}
          />
          <span id="support-description-hint" className={ui.hint}>
            {t.form.descriptionHint}
          </span>
          {fieldErrors.description && (
            <span className={ui.fieldError}>{fieldErrors.description}</span>
          )}
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="support-files">
            {t.form.files}
          </label>
          <input
            id="support-files"
            type="file"
            multiple
            aria-describedby="support-files-hint"
            onChange={(e) => setFiles([...(e.target.files ?? [])])}
          />
          <span id="support-files-hint" className={ui.hint}>
            {t.form.filesHint}
          </span>
        </div>
        {error && (
          <p role="alert" className={ui.alert}>
            {error}
          </p>
        )}
        <div>
          <button type="submit" className={ui.btn} disabled={busy}>
            {busy ? t.form.sending : t.form.submit}
          </button>
        </div>
      </form>
    </>
  );
}
