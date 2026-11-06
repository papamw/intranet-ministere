import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { fr } from '../../i18n/fr';
import { ApiError } from '../api/client';
import { useAuth, useProfile } from './AuthContext';
import { AuthShell, Field, authStyles as s } from './AuthShell';

const MIN_LENGTH = 12;

export function ChangePasswordPage() {
  const { changePassword, logout } = useAuth();
  const { mustChangePassword } = useProfile();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{
    current?: string;
    next?: string;
    confirm?: string;
    form?: string;
  }>({});
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const found: typeof errors = {};
    if (!current) found.current = fr.changePassword.currentRequired;
    if (next.length < MIN_LENGTH) found.next = fr.changePassword.tooShort;
    else if (next !== confirm) found.confirm = fr.changePassword.mismatch;
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      await changePassword(current, next);
      navigate('/', { replace: true });
    } catch (e) {
      if (e instanceof ApiError) {
        const field = e.fieldErrors.find((f) => f.field === 'newPassword');
        setErrors(field ? { next: field.message } : { form: e.message });
      } else setErrors({ form: fr.errors.generic });
      setCurrent('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={fr.changePassword.title}
      intro={mustChangePassword ? fr.changePassword.introForced : fr.changePassword.intro}
    >
      <form className={s.form} onSubmit={onSubmit} noValidate>
        <div role="alert">{errors.form && <p className={s.alert}>{errors.form}</p>}</div>
        <Field
          label={fr.changePassword.current}
          type="password"
          value={current}
          onChange={setCurrent}
          autoComplete="current-password"
          error={errors.current}
          autoFocus
        />
        <Field
          label={fr.changePassword.next}
          type="password"
          value={next}
          onChange={setNext}
          autoComplete="new-password"
          hint={fr.changePassword.hint}
          error={errors.next}
        />
        <Field
          label={fr.changePassword.confirm}
          type="password"
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
          error={errors.confirm}
        />
        <div className={s.actions}>
          <button className={s.button} type="submit" disabled={busy}>
            {busy ? fr.changePassword.submitting : fr.changePassword.submit}
          </button>
          <button className={s.link} type="button" onClick={() => void logout()}>
            {fr.changePassword.logout}
          </button>
        </div>
      </form>
    </AuthShell>
  );
}
