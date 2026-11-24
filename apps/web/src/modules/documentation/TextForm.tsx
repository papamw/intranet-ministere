import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError, api } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { SelectField, TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import type { Kind, Page, TextDetail, TextSummary } from './types';

const t = fr.documentation;
const f = t.form;
const KINDS = Object.keys(t.kind) as Kind[];

/** Création ou modification d'un texte (responsables). Le fichier se joint ici à la création, ou sur la page du texte. */
export function TextForm() {
  const { id } = useParams();
  const existing = useApi<TextDetail>(id ? `/documentation/texts/${id}` : null);
  if (!id) return <Form />;
  return (
    <Loadable state={existing.state} reload={existing.reload}>
      {(data) => <Form text={data} />}
    </Loadable>
  );
}

function Form({ text }: { text?: TextDetail }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState(text?.title ?? '');
  const [kind, setKind] = useState<Kind>(text?.kind ?? 'decree');
  const [reference, setReference] = useState(text?.reference ?? '');
  const [summary, setSummary] = useState(text?.summary ?? '');
  const [signedOn, setSignedOn] = useState(text?.signedOn ?? '');
  const [effectiveOn, setEffectiveOn] = useState(text?.effectiveOn ?? '');
  const [replacesId, setReplacesId] = useState(text?.replaces?.id ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const others = useApi<Page<TextSummary>>('/documentation/texts?scope=all&pageSize=50');
  useEffect(() => {
    document.title = `${text ? f.editTitle : f.newTitle} — ${fr.appName}`;
  }, [text]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (title.trim().length < 3) found.title = f.required;
    if (summary.trim().length < 5) found.summary = f.required;
    setErrors(found);
    setError('');
    if (Object.keys(found).length) return;
    const payload = {
      title,
      kind,
      reference: reference.trim() || null,
      summary,
      signedOn: signedOn || null,
      effectiveOn: effectiveOn || null,
      replacesId: replacesId || null,
    };
    setBusy(true);
    try {
      const saved = text
        ? await api.patch<TextDetail>(`/documentation/texts/${text.id}`, payload)
        : await api.post<TextDetail>('/documentation/texts', payload);
      if (file) {
        const form = new FormData();
        form.append('file', file);
        await api.upload(`/documentation/texts/${saved.id}/file`, form);
      }
      navigate(`/documentation/${saved.id}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        const next: Record<string, string> = {};
        for (const fe of err.fieldErrors) next[fe.field] = fe.message;
        setErrors(next);
        if (!Object.keys(next).length) setError(err.message);
      } else setError(fr.errors.generic);
      setBusy(false);
    }
  }

  const candidates = (others.state.status === 'ready' ? others.state.data.items : []).filter(
    (x) => x.id !== text?.id,
  );

  return (
    <>
      <Head title={text ? f.editTitle : f.newTitle} subtitle={f.subtitle} />
      <form
        className={ui.card}
        onSubmit={submit}
        noValidate
        aria-label={text ? f.editTitle : f.newTitle}
      >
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
          label={f.reference}
          hint={f.referenceHint}
          value={reference}
          onChange={setReference}
          error={errors.reference}
        />
        <div className={ui.field}>
          <label className={ui.label} htmlFor="doc-summary">
            {f.summary}
          </label>
          <textarea
            id="doc-summary"
            className={ui.input}
            rows={5}
            value={summary}
            required
            aria-invalid={errors.summary ? true : undefined}
            onChange={(e) => setSummary(e.target.value)}
          />
          {errors.summary && <span className={ui.fieldError}>{errors.summary}</span>}
        </div>
        <TextField
          label={f.signedOn}
          type="date"
          value={signedOn}
          onChange={setSignedOn}
          error={errors.signedOn}
        />
        <TextField
          label={f.effectiveOn}
          type="date"
          value={effectiveOn}
          onChange={setEffectiveOn}
          error={errors.effectiveOn}
        />
        <SelectField
          label={f.replaces}
          value={replacesId}
          onChange={setReplacesId}
          options={[
            { value: '', label: f.none },
            ...candidates.map((x) => ({
              value: x.id,
              label: `${x.reference ? `${x.reference} — ` : ''}${x.title}`,
            })),
          ]}
          error={errors.replacesId}
        />
        <div className={ui.field}>
          <label className={ui.label} htmlFor="doc-file">
            {f.file}
          </label>
          <input
            id="doc-file"
            type="file"
            aria-describedby="doc-file-hint"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <span id="doc-file-hint" className={ui.hint}>
            {f.fileHint}
          </span>
        </div>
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
            onClick={() => navigate(text ? `/documentation/${text.id}` : '/documentation')}
          >
            {f.cancel}
          </button>
        </div>
      </form>
    </>
  );
}
