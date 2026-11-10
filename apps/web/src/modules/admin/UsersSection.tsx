import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import { SelectField, TextField } from '../../core/ui/Form';
import { Pagination } from '../../core/ui/Pagination';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Loadable } from './Loadable';
import { SectionHead } from './SectionHead';
import { UserForm } from './UserForm';
import { ROLE_ORDER, type AdminUser, type Department, type Page, type Role } from './types';

const t = fr.admin.users;
const PAGE_SIZE = 25;

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** L'état est dit en toutes lettres, jamais par la seule couleur (EA-06). */
function stateOf(u: AdminUser): string {
  if (!u.active) return t.stateInactive;
  if (u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now()) return t.stateLocked;
  if (u.mustChangePassword) return t.stateProvisional;
  return t.stateActive;
}

export function UsersSection() {
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const search = useDebounced(query);
  const [panel, setPanel] = useState<{ mode: 'create' } | { mode: 'edit'; user: AdminUser } | null>(
    null,
  );

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (search.trim()) params.set('query', search.trim());
  if (role) params.set('role', role);
  if (status) params.set('active', status);
  const users = useApi<Page<AdminUser>>(`/admin/users?${params}`);
  const roles = useApi<{ items: Role[] }>('/admin/roles');
  const departments = useApi<{ items: Department[] }>('/admin/departments');

  const roleItems = roles.state.status === 'ready' ? roles.state.data.items : [];
  const deptItems = departments.state.status === 'ready' ? departments.state.data.items : [];
  const sortedRoles = [...roleItems].sort(
    (a, b) => ROLE_ORDER.indexOf(a.code as never) - ROLE_ORDER.indexOf(b.code as never),
  );

  const roleName = (code: string) =>
    fr.admin.roleNames[code as keyof typeof fr.admin.roleNames] ?? code;

  return (
    <>
      <SectionHead title={t.title} subtitle={t.subtitle}>
        <div className={ui.row}>
          <Link className={ui.btnSecondary} to="/admin/utilisateurs/import">
            {t.import}
          </Link>
          <button type="button" className={ui.btn} onClick={() => setPanel({ mode: 'create' })}>
            {t.create}
          </button>
        </div>
      </SectionHead>

      {panel && (
        <UserForm
          key={panel.mode === 'edit' ? panel.user.id : 'create'}
          user={
            panel.mode === 'edit'
              ? // L'utilisateur le plus récent de la liste (après un déblocage, par exemple), à défaut celui d'origine.
                (users.state.status === 'ready' &&
                  users.state.data.items.find((u) => u.id === panel.user.id)) ||
                panel.user
              : undefined
          }
          departments={deptItems}
          roles={roleItems}
          onDone={users.reload}
          onClose={() => setPanel(null)}
        />
      )}

      <section className={ui.card} aria-label={t.table}>
        <div className={ui.grid}>
          <TextField
            label={t.search}
            type="search"
            value={query}
            onChange={(v) => {
              setQuery(v);
              setPage(1);
            }}
          />
          <SelectField
            label={t.role}
            value={role}
            onChange={(v) => {
              setRole(v);
              setPage(1);
            }}
            options={[
              { value: '', label: t.allRoles },
              ...sortedRoles.map((r) => ({ value: r.code, label: r.name })),
            ]}
          />
          <SelectField
            label={t.status}
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={[
              { value: '', label: t.allStatuses },
              { value: 'true', label: t.active },
              { value: 'false', label: t.inactive },
            ]}
          />
        </div>

        <Loadable state={users.state} reload={users.reload}>
          {(data) => (
            <>
              <div className={ui.tableWrap}>
                <table className={ui.table}>
                  <caption>{t.table}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t.employeeNumber}</th>
                      <th scope="col">{t.name}</th>
                      <th scope="col">{t.email}</th>
                      <th scope="col">{t.department}</th>
                      <th scope="col">{t.roles}</th>
                      <th scope="col">{t.state}</th>
                      <th scope="col">{t.actions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((u) => (
                      <tr key={u.id}>
                        <td className={ui.nowrap}>{u.employeeNumber}</td>
                        <td>
                          {u.firstName} {u.lastName}
                        </td>
                        <td>{u.email}</td>
                        <td>{u.department?.code ?? fr.admin.common.none}</td>
                        <td>{u.roles.map(roleName).join(', ')}</td>
                        <td>{stateOf(u)}</td>
                        <td>
                          <button
                            type="button"
                            className={ui.btnSecondary}
                            aria-label={`${t.edit} ${u.firstName} ${u.lastName}`}
                            onClick={() => setPanel({ mode: 'edit', user: u })}
                          >
                            {t.edit}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {data.items.length === 0 && <p className={ui.empty}>{t.none}</p>}
              </div>
              <Pagination
                page={data.page}
                pageSize={data.pageSize}
                total={data.total}
                onChange={setPage}
              />
            </>
          )}
        </Loadable>
      </section>
    </>
  );
}
