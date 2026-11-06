import { useState } from 'react';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { CheckGroup, Checkbox } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './admin.module.css';
import { Loadable } from './Loadable';
import { SectionHead } from './SectionHead';
import { ROLE_ORDER, type Role } from './types';

const t = fr.admin.roles;
interface Permission {
  permission: string;
  module: string;
}

function RoleCard({
  role,
  permissions,
  onSaved,
  onMessage,
  onError,
}: {
  role: Role;
  permissions: Permission[];
  onSaved(code: string, permissions: string[]): void;
  onMessage(message: string): void;
  onError(message: string): void;
}) {
  const [selected, setSelected] = useState(role.permissions);
  const [busy, setBusy] = useState(false);
  const isAdmin = role.code === 'admin';
  const dirty =
    JSON.stringify([...selected].sort()) !== JSON.stringify([...role.permissions].sort());
  const groups = [...new Set(permissions.map((p) => p.module))].sort((a, b) =>
    a === 'core' ? -1 : b === 'core' ? 1 : a.localeCompare(b),
  );

  async function save() {
    setBusy(true);
    try {
      const res = await api.put<{ permissions: string[] }>(
        `/admin/roles/${role.code}/permissions`,
        { permissions: selected },
      );
      onSaved(role.code, res.permissions);
      onMessage(t.saved(role.name));
    } catch (e) {
      onError(e instanceof ApiError ? e.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={ui.card} aria-labelledby={`role-${role.code}`}>
      <div className={`${ui.row} ${ui.spread}`}>
        <h2 id={`role-${role.code}`} className={ui.cardTitle}>
          {role.name}
        </h2>
        <span className={ui.pill}>{t.users(role.users)}</span>
      </div>
      {role.description && <p className={s.lead}>{role.description}</p>}
      {isAdmin && <p className={ui.muted}>{t.adminKeepsCore}</p>}
      {groups.map((group) => (
        <CheckGroup
          key={group}
          legend={`${t.permissions} — ${group === 'core' ? t.coreModule : group}`}
        >
          {permissions
            .filter((p) => p.module === group)
            .map((p) => (
              <Checkbox
                key={p.permission}
                light
                label={p.permission}
                checked={selected.includes(p.permission)}
                disabled={isAdmin && p.module === 'core'}
                onChange={(on) =>
                  setSelected((cur) =>
                    on ? [...cur, p.permission] : cur.filter((x) => x !== p.permission),
                  )
                }
              />
            ))}
        </CheckGroup>
      ))}
      <div>
        <button
          type="button"
          className={ui.btn}
          disabled={!dirty || busy}
          onClick={() => void save()}
          aria-label={`${fr.admin.common.save} — ${role.name}`}
        >
          {busy ? fr.admin.common.saving : fr.admin.common.save}
        </button>
      </div>
    </section>
  );
}

export function RolesSection() {
  const roles = useApi<{ items: Role[] }>('/admin/roles');
  const permissions = useApi<{ items: Permission[] }>('/admin/permissions');
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  return (
    <>
      <SectionHead title={t.title} subtitle={t.subtitle} />
      <div role="status">{message && <p className={ui.success}>{message}</p>}</div>
      <div role="alert">{error && <p className={ui.alert}>{error}</p>}</div>
      <Loadable state={roles.state} reload={roles.reload}>
        {(r) => (
          <Loadable state={permissions.state} reload={permissions.reload}>
            {(p) => (
              <div className={ui.stack}>
                {[...r.items]
                  .sort(
                    (a, b) =>
                      ROLE_ORDER.indexOf(a.code as never) - ROLE_ORDER.indexOf(b.code as never),
                  )
                  .map((role) => (
                    <RoleCard
                      key={role.code}
                      role={role}
                      permissions={p.items}
                      onSaved={(code, perms) =>
                        roles.setData((d) => ({
                          items: d.items.map((x) =>
                            x.code === code ? { ...x, permissions: perms } : x,
                          ),
                        }))
                      }
                      onMessage={(m) => {
                        setMessage(m);
                        setError(undefined);
                      }}
                      onError={(m) => {
                        setError(m);
                        setMessage(undefined);
                      }}
                    />
                  ))}
              </div>
            )}
          </Loadable>
        )}
      </Loadable>
    </>
  );
}
