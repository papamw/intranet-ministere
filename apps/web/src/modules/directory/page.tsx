import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApi } from '../../core/api/useApi';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';

const t = fr.directory;

interface Department {
  id: string;
  code: string;
  name: string;
}
interface Entry {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  department: Department | null;
}
interface Result {
  total: number;
  page: number;
  pageSize: number;
  items: Entry[];
}

/** Annuaire des agents (module d'essai, phase 6) : lecture seule, réservé aux agents connectés. */
export default function DirectoryPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const department = params.get('direction') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [draft, setDraft] = useState(q);

  useEffect(() => {
    document.title = `${t.title} — ${fr.appName}`;
  }, []);
  useEffect(() => setDraft(q), [q]);

  const departments = useApi<{ items: Department[] }>('/directory/departments');
  const query = new URLSearchParams();
  if (q) query.set('q', q);
  if (department) query.set('department', department);
  if (page > 1) query.set('page', String(page));
  const list = useApi<Result>(`/directory${query.size ? `?${query}` : ''}`);

  const update = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    update({ q: draft.trim(), page: '' });
  };

  return (
    <div className={ui.stack}>
      <div className={ui.stack}>
        <h1 style={{ margin: 0 }}>{t.title}</h1>
        <p className={ui.muted}>{t.subtitle}</p>
      </div>
      <form className={ui.row} role="search" aria-label={t.title} onSubmit={submit}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="dir-q">
            {t.searchLabel}
          </label>
          <input
            id="dir-q"
            className={ui.input}
            type="search"
            value={draft}
            maxLength={100}
            onChange={(e) => setDraft(e.target.value)}
          />
        </div>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="dir-dept">
            {t.departmentLabel}
          </label>
          <select
            id="dir-dept"
            className={ui.input}
            value={department}
            onChange={(e) => update({ direction: e.target.value, page: '' })}
          >
            <option value="">{t.allDepartments}</option>
            {departments.state.status === 'ready' &&
              departments.state.data.items.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        </div>
        <button type="submit" className={ui.btn}>
          {t.submit}
        </button>
      </form>

      {list.state.status === 'loading' && <p role="status">{fr.loading}</p>}
      {list.state.status === 'error' && (
        <div role="alert" className={ui.stack}>
          <p className={ui.alert}>{list.state.message}</p>
          <div>
            <button type="button" className={ui.btnSecondary} onClick={list.reload}>
              {fr.nav.retry}
            </button>
          </div>
        </div>
      )}
      {list.state.status === 'ready' && (
        <>
          <p role="status" className={ui.muted}>
            {list.state.data.total === 0 ? t.none : t.count(list.state.data.total)}
          </p>
          {list.state.data.items.length > 0 && (
            <div className={ui.tableWrap}>
              <table className={ui.table}>
                <caption className={ui.vh}>{t.title}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t.cols.name}</th>
                    <th scope="col">{t.cols.department}</th>
                    <th scope="col">{t.cols.email}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.state.data.items.map((u) => (
                    <tr key={u.id}>
                      <th scope="row">
                        {u.firstName} {u.lastName}
                      </th>
                      <td>{u.department?.name ?? t.noDepartment}</td>
                      <td>
                        <a href={`mailto:${u.email}`}>{u.email}</a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {list.state.data.total > list.state.data.pageSize && (
            <nav className={ui.pager} aria-label={t.pagination}>
              <button
                type="button"
                className={ui.btnSecondary}
                disabled={page <= 1}
                onClick={() => update({ page: String(page - 1) })}
              >
                {t.previous}
              </button>
              <span>
                {t.pageOf(page, Math.ceil(list.state.data.total / list.state.data.pageSize))}
              </span>
              <button
                type="button"
                className={ui.btnSecondary}
                disabled={page * list.state.data.pageSize >= list.state.data.total}
                onClick={() => update({ page: String(page + 1) })}
              >
                {t.next}
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
