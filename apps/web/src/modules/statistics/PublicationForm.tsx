import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError, api } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { SelectField, TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import type { Kind, PublicationDetail } from './types';

const t = fr.statistics;
const f = t.form;
const KINDS = Object.keys(t.kind) as Kind[];

/** Création ou modification d'une publication. Le fichier se joint ici à la création, ou sur la page de la publication. */
export function PublicationForm() {
  const { id } = useParams();
  const existing = useApi<PublicationDetail>(id ? `/statistics/publications/${id}` : null);
  if (!id) return <Form />;
  return (
    <Loadable state={existing.state} reload={existing.reload}>
      {(data) => <Form publication={data} />}
    </Loadable>
  );
}

function Form({ publication }: { publication?: PublicationDetail }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState(publication?.title ?? '');
  const [kind, setKind] = useState<Kind>(publication?.kind ?? 'report');
  const [summary, setSummary] = useState(publication?.summary ?? '');
  const [year, setYear] = useState(publication?.year ? String(publication.year) : '');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const heading = publication ? f.editTitle : f.newTitle;
  useEffect(() => {
    document.title = `${heading} — ${fr.appName}`;
  }, [heading]);
  /** Le fichier d'une publication publiée ne se remplace pas à chaud. */
  const canAttach = !publication || publication.status === 'draft';

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (title.trim().length < 3) found.title = f.required;
    if (summary.trim().length < 5) found.summary = f.required;
    if (year && !/^(19|20|21)\d{2}$/.test(year)) found.year = f.badYear;
    setErrors(found);
    setError('');
    if (Object.keys(found).length) return;
    const payload = { title, kind, summary, year: year ? Number(year) : null };
    setBusy(true);
    let saved: PublicationDetail | null = null;
    try {
      saved = publication
        ? await api.patch<PublicationDetail>(`/statistics/publications/${publication.id}`, payload)
        : await api.post<PublicationDetail>('/statistics/publications', payload);
      if (file) {
        const form = new FormData();
        form.append('file', file);
        await api.upload(`/statistics/publications/${saved.id}/file`, form);
      }
      navigate(`/statistiques/${saved.id}`, { replace: true });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : fr.errors.generic;
      // La publication est enregistrée mais le fichier refusé : on l'ouvre, sans créer de doublon.
      if (saved) {
        navigate(`/statistiques/${saved.id}`, { replace: true, state: { error: message } });
        return;
      }
      const next: Record<string, string> = {};
      if (err instanceof ApiError) for (const fe of err.fieldErrors) next[fe.field] = fe.message;
      setErrors(next);
      if (!Object.keys(next).length) setError(message);
      setBusy(false);
    }
  }

  return (
    <>
      <Head title={heading} subtitle={f.subtitle} />
      <form className={ui.card} onSubmit={submit} noValidate aria-label={heading}>
        <TextField
          label={f.title}
          value={title}
          onChange={setTitle}
          error={errors.title}
          required
        />
        <SelectField
          label={f.kind}
          value={kind}
          onChange={(v) => setKind(v as Kind)}
          options={KINDS.map((k) => ({ value: k, label: t.kind[k] }))}
        />
        <TextField
          label={f.year}
          hint={f.yearHint}
          value={year}
          onChange={setYear}
          error={errors.year}
        />
        <div className={ui.field}>
          <label className={ui.label} htmlFor="stat-summary">
            {f.summary}
          </label>
          <textarea
            id="stat-summary"
            className={ui.input}
            rows={5}
            value={summary}
            required
            aria-invalid={errors.summary ? true : undefined}
            onChange={(e) => setSummary(e.target.value)}
          />
          {errors.summary && <span className={ui.fieldError}>{errors.summary}</span>}
        </div>
        {canAttach && (
          <div className={ui.field}>
            <label className={ui.label} htmlFor="stat-file">
              {f.file}
            </label>
            <input
              id="stat-file"
              type="file"
              aria-describedby="stat-file-hint"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <span id="stat-file-hint" className={ui.hint}>
              {f.fileHint}
            </span>
          </div>
        )}
        {error && (
          <p role="alert" className={ui.alert}>
            {error}
          </p>
        )}
        <div className={ui.row}>
          <button type="submit" className={ui.btn} disabled={busy}>
            {busy ? f.saving : f.save}
          </button>
          <button
            type="button"
            className={ui.btnSecondary}
            onClick={() =>
              navigate(publication ? `/statistiques/${publication.id}` : '/statistiques')
            }
          >
            {f.cancel}
          </button>
        </div>
      </form>
    </>
  );
}
