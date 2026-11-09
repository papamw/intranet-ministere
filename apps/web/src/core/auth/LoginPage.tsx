import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { fr } from '../../i18n/fr';
import { ApiError } from '../api/client';
import { useAuth } from './AuthContext';
import { AuthShell, Field, authStyles as s } from './AuthShell';
import { CHANGE_PASSWORD_PATH } from './RequireAuth';

export function LoginPage() {
  const { state, login, acknowledgeExpiry } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string; expired?: boolean } | null)?.from ?? '/';
  const expired = (location.state as { expired?: boolean } | null)?.expired === true;

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  // Le message d'expiration vient de l'adresse : l'état « expiré » peut être levé, pour continuer en visiteur.
  useEffect(() => acknowledgeExpiry(), [acknowledgeExpiry]);

  if (state.status === 'authenticated') {
    return <Navigate to={state.profile.mustChangePassword ? CHANGE_PASSWORD_PATH : from} replace />;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setError(fr.login.required);
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const profile = await login(identifier.trim(), password);
      navigate(profile.mustChangePassword ? CHANGE_PASSWORD_PATH : from, { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title={fr.login.title} intro={fr.login.intro}>
      {expired && !error && (
        <p className={s.notice} role="status">
          {fr.login.expired}
        </p>
      )}
      <form className={s.form} onSubmit={onSubmit} noValidate>
        {/* Zone d'annonce toujours présente pour que les lecteurs d'écran lisent l'erreur dès son apparition (EA-07). */}
        <div role="alert">{error && <p className={s.alert}>{error}</p>}</div>
        <Field
          label={fr.login.identifier}
          value={identifier}
          onChange={setIdentifier}
          autoComplete="username"
          autoFocus
        />
        <Field
          label={fr.login.password}
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
        />
        <div className={s.actions}>
          <button className={s.button} type="submit" disabled={busy}>
            {busy ? fr.login.submitting : fr.login.submit}
          </button>
          <Link to={from}>{fr.login.continueAsVisitor}</Link>
        </div>
      </form>
    </AuthShell>
  );
}
