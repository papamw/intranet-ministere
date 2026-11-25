import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError, api } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { Checkbox, SelectField, TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import type { CourseDetail, Mode } from './types';

const t = fr.training;

/** Création et modification d'une formation (FOR-04), réservées au responsable. */
export function CourseForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const existing = useApi<CourseDetail>(id ? '/training/courses/' + id : null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [audience, setAudience] = useState('');
  const [duration, setDuration] = useState('');
  const [mode, setMode] = useState<Mode>('onsite');
  const [location, setLocation] = useState('');
  const [instructor, setInstructor] = useState('');
  const [theme, setTheme] = useState('');
  const [active, setActive] = useState(true);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (existing.state.status !== 'ready') return;
    const c = existing.state.data;
    setTitle(c.title);
    setDescription(c.description);
    setAudience(c.audience);
    setDuration(c.duration);
    setMode(c.mode);
    setLocation(c.location);
    setInstructor(c.instructor);
    setTheme(c.theme);
    setActive(c.active);
  }, [existing.state]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (title.trim().length < 3) found.title = t.manage.required;
    if (description.trim().length < 5) found.description = t.manage.required;
    setFieldErrors(found);
    setError('');
    if (Object.keys(found).length) return;
    const body = {
      title,
      description,
      audience,
      duration,
      mode,
      location,
      instructor,
      theme,
      active,
    };
    try {
      const saved = id
        ? await api.patch<{ id: string }>('/training/courses/' + id, body)
        : await api.post<{ id: string }>('/training/courses', body);
      navigate('/formations/' + saved.id, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        const next: Record<string, string> = {};
        for (const f of err.fieldErrors) next[f.field] = f.message;
        setFieldErrors(next);
        if (!Object.keys(next).length) setError(err.message);
      } else setError(fr.errors.generic);
    }
  }

  const heading = id ? t.manage.editTitle : t.manage.newTitle;
  return (
    <div className={ui.stack}>
      <Head title={heading} />
      <form className={ui.card} onSubmit={submit} noValidate aria-label={heading}>
        <TextField
          label={t.manage.title}
          value={title}
          onChange={setTitle}
          error={fieldErrors.title}
          required
        />
        <div className={ui.field}>
          <label className={ui.label} htmlFor="training-description">
            {t.manage.description}
          </label>
          <textarea
            id="training-description"
            className={ui.input}
            rows={6}
            value={description}
            required
            aria-invalid={fieldErrors.description ? true : undefined}
            onChange={(e) => setDescription(e.target.value)}
          />
          {fieldErrors.description && (
            <span className={ui.fieldError}>{fieldErrors.description}</span>
          )}
        </div>
        <TextField label={t.manage.audience} value={audience} onChange={setAudience} />
        <TextField label={t.manage.duration} value={duration} onChange={setDuration} />
        <SelectField
          label={t.manage.mode}
          value={mode}
          onChange={(v) => setMode(v as Mode)}
          options={[
            { value: 'onsite', label: t.mode.onsite },
            { value: 'remote', label: t.mode.remote },
          ]}
        />
        <TextField label={t.manage.location} value={location} onChange={setLocation} />
        <TextField label={t.manage.instructor} value={instructor} onChange={setInstructor} />
        <TextField label={t.manage.theme} value={theme} onChange={setTheme} />
        {id && <Checkbox label={t.manage.active} checked={active} onChange={setActive} />}
        {error && (
          <p role="alert" className={ui.alert}>
            {error}
          </p>
        )}
        <div>
          <button type="submit" className={ui.btn}>
            {t.manage.save}
          </button>
        </div>
      </form>
    </div>
  );
}
