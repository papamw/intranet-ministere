import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../core/api/client';
import { CheckGroup, Checkbox, SelectField, TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { ProvisionalPassword } from './ProvisionalPassword';
import { ROLE_ORDER, type AdminUser, type Department, type Role } from './types';

const t = fr.admin.users;

type Errors = Partial<
  Record<'employeeNumber' | 'firstName' | 'lastName' | 'email' | 'roles' | 'form', string>
>;

/** Création (sans `user`) ou modification d'un utilisateur (EF-62). */
export function UserForm({
  user,
  departments,
  roles,
  onDone,
  onClose,
}: {
  user?: AdminUser;
  departments: Department[];
  roles: Role[];
  /** Appelé après une création ou une modification réussie, pour recharger la liste. */
  onDone(): void;
  onClose(): void;
}) {
  const editing = Boolean(user);
  const [employeeNumber, setEmployeeNumber] = useState(user?.employeeNumber ?? '');
  const [firstName, setFirstName] = useState(user?.firstName ?? '');
  const [lastName, setLastName] = useState(user?.lastName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [departmentId, setDepartmentId] = useState(user?.department?.id ?? '');
  const [selected, setSelected] = useState<string[]>(user?.roles ?? ['agent']);
  const [active, setActive] = useState(user?.active ?? true);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const [secret, setSecret] = useState<{ title: string; password: string }>();
  const [confirmReset, setConfirmReset] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Le focus se place sur le titre du panneau quand il s'ouvre (lecteurs d'écran, clavier).
  useEffect(() => headingRef.current?.focus(), [user?.id]);

  const roleOptions = [...roles].sort(
    (a, b) => ROLE_ORDER.indexOf(a.code as never) - ROLE_ORDER.indexOf(b.code as never),
  );
  const locked = user?.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now();

  function fail(e: unknown) {
    if (e instanceof ApiError) {
      const next: Errors = {};
      for (const f of e.fieldErrors) next[f.field as keyof Errors] = f.message;
      if (!Object.keys(next).length) next.form = e.message;
      setErrors(next);
    } else setErrors({ form: fr.errors.generic });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(undefined);
    setSecret(undefined);
    const found: Errors = {};
    if (!editing && !employeeNumber.trim()) found.employeeNumber = t.required;
    if (!firstName.trim()) found.firstName = t.required;
    if (!lastName.trim()) found.lastName = t.required;
    if (!email.trim()) found.email = t.required;
    if (!selected.length) found.roles = t.required;
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      if (user) {
        await api.patch(`/admin/users/${user.id}`, {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          departmentId: departmentId || null,
          roles: selected,
          active,
        });
        setMessage(t.saved);
      } else {
        const res = await api.post<{ provisionalPassword: string }>('/admin/users', {
          employeeNumber: employeeNumber.trim(),
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          departmentId: departmentId || null,
          roles: selected,
        });
        setSecret({ title: t.created, password: res.provisionalPassword });
      }
      onDone();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (!user) return;
    setBusy(true);
    setErrors({});
    try {
      const res = await api.post<{ provisionalPassword: string }>(
        `/admin/users/${user.id}/reset-password`,
      );
      setSecret({ title: t.resetDone, password: res.provisionalPassword });
      setConfirmReset(false);
      onDone();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function unlock() {
    if (!user) return;
    setBusy(true);
    try {
      await api.patch(`/admin/users/${user.id}`, { unlock: true });
      setMessage(t.unlocked);
      onDone();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  const done = Boolean(secret) && !editing;
  return (
    <section className={ui.card} aria-labelledby="user-form-title">
      <h2 id="user-form-title" className={ui.cardTitle} tabIndex={-1} ref={headingRef}>
        {editing ? `${t.editTitle} — ${user!.firstName} ${user!.lastName}` : t.newTitle}
      </h2>

      <div role="alert">{errors.form && <p className={ui.alert}>{errors.form}</p>}</div>
      <div role="status">{message && <p className={ui.success}>{message}</p>}</div>
      {secret && (
        <ProvisionalPassword
          title={secret.title}
          password={secret.password}
          onClose={() => (done ? onClose() : setSecret(undefined))}
        />
      )}

      {!done && (
        <form className={ui.form} onSubmit={onSubmit} noValidate>
          <div className={ui.grid}>
            {editing ? (
              <div className={ui.field}>
                <span className={ui.label}>{t.employeeNumber}</span>
                <span>{user!.employeeNumber}</span>
              </div>
            ) : (
              <TextField
                label={t.employeeNumber}
                value={employeeNumber}
                onChange={setEmployeeNumber}
                error={errors.employeeNumber}
              />
            )}
            <TextField
              label={t.firstName}
              value={firstName}
              onChange={setFirstName}
              error={errors.firstName}
              autoComplete="off"
            />
            <TextField
              label={t.lastName}
              value={lastName}
              onChange={setLastName}
              error={errors.lastName}
              autoComplete="off"
            />
            <TextField
              label={t.email}
              type="email"
              value={email}
              onChange={setEmail}
              error={errors.email}
              autoComplete="off"
            />
            <SelectField
              label={t.department}
              value={departmentId}
              onChange={setDepartmentId}
              options={[
                { value: '', label: t.noDepartment },
                ...departments.map((d) => ({ value: d.id, label: d.name })),
              ]}
            />
          </div>
          <CheckGroup legend={t.rolesLegend} hint={errors.roles ?? t.rolesHint}>
            {roleOptions.map((r) => (
              <Checkbox
                key={r.code}
                light
                label={r.name}
                checked={selected.includes(r.code)}
                onChange={(on) =>
                  setSelected((cur) => (on ? [...cur, r.code] : cur.filter((c) => c !== r.code)))
                }
              />
            ))}
          </CheckGroup>
          {editing && <Checkbox label={t.accountActive} checked={active} onChange={setActive} />}
          <div className={ui.row}>
            <button type="submit" className={ui.btn} disabled={busy}>
              {busy ? fr.admin.common.saving : editing ? fr.admin.common.save : t.createSubmit}
            </button>
            <button type="button" className={ui.btnSecondary} onClick={onClose}>
              {fr.admin.common.cancel}
            </button>
          </div>
        </form>
      )}

      {editing && (
        <div className={ui.stack}>
          <div className={ui.row}>
            {locked && (
              <button
                type="button"
                className={ui.btnSecondary}
                disabled={busy}
                onClick={() => void unlock()}
              >
                {t.unlock}
              </button>
            )}
            {!confirmReset ? (
              <button
                type="button"
                className={ui.btnSecondary}
                disabled={busy}
                onClick={() => setConfirmReset(true)}
              >
                {t.reset}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={ui.btn}
                  disabled={busy}
                  onClick={() => void reset()}
                >
                  {t.resetConfirm}
                </button>
                <button
                  type="button"
                  className={ui.btnSecondary}
                  onClick={() => setConfirmReset(false)}
                >
                  {fr.admin.common.cancel}
                </button>
              </>
            )}
          </div>
          {confirmReset && <span className={ui.muted}>{t.resetHelp}</span>}
        </div>
      )}
    </section>
  );
}
