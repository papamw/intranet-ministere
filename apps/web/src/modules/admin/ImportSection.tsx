import { useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../../core/api/client';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { SectionHead } from './SectionHead';

const t = fr.admin.import;

interface PreviewRow {
  line: number;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  department: string | null;
  roles: string[];
}
interface Preview {
  valid: boolean;
  count: number;
  errors: { line: number; message: string }[];
  rows: PreviewRow[];
}
interface Done {
  count: number;
  accounts: {
    employeeNumber: string;
    firstName: string;
    lastName: string;
    email: string;
    provisionalPassword: string;
  }[];
}

/** Lecture du fichier choisi, en UTF-8 (FileReader : disponible partout, y compris dans les tests). */
const readText = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file, 'utf-8');
  });

/** Import CSV des utilisateurs (EF-62) : vérification complète d'abord, création ensuite, tout ou rien. */
export function ImportSection() {
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setPreview(null);
    setError('');
    if (!file) return;
    try {
      setCsv(await readText(file));
      setFileName(file.name);
    } catch {
      setCsv('');
      setError(t.readError);
    }
  }

  async function check() {
    setBusy(true);
    setError('');
    try {
      setPreview(await api.post<Preview>('/admin/users/import/preview', { csv }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    setBusy(true);
    setError('');
    try {
      setDone(await api.post<Done>('/admin/users/import', { csv }));
      setPreview(null);
      setCsv('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  // Les mots de passe restent dans le navigateur : fichier texte local, jamais un CSV (un tableur interprète « - » ou « = »).
  function download(accounts: Done['accounts']) {
    const text = accounts
      .map((a) => `${a.employeeNumber}\t${a.firstName} ${a.lastName}\t${a.provisionalPassword}`)
      .join('\n');
    const url = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = t.downloadName;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <SectionHead title={t.title} subtitle={t.subtitle}>
        <Link className={ui.btnSecondary} to="/admin/utilisateurs">
          {t.back}
        </Link>
      </SectionHead>

      {done ? (
        <section className={ui.card} aria-labelledby="import-done">
          <h2 id="import-done" className={ui.cardTitle}>
            {t.doneTitle(done.count)}
          </h2>
          <p className={ui.notice} role="status">
            {t.doneHelp}
          </p>
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <caption>{t.doneTitle(done.count)}</caption>
              <thead>
                <tr>
                  <th scope="col">{t.employeeNumber}</th>
                  <th scope="col">{t.name}</th>
                  <th scope="col">{t.email}</th>
                  <th scope="col">{t.password}</th>
                </tr>
              </thead>
              <tbody>
                {done.accounts.map((a) => (
                  <tr key={a.employeeNumber}>
                    <td>{a.employeeNumber}</td>
                    <td>
                      {a.firstName} {a.lastName}
                    </td>
                    <td>{a.email}</td>
                    <td>
                      <span className={ui.secret}>{a.provisionalPassword}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={ui.row}>
            <button type="button" className={ui.btn} onClick={() => download(done.accounts)}>
              {t.download}
            </button>
            <button type="button" className={ui.btnSecondary} onClick={() => setDone(null)}>
              {t.newImport}
            </button>
          </div>
        </section>
      ) : (
        <section className={ui.card} aria-label={t.title}>
          <p>{t.help}</p>
          <div>
            <a className={ui.btnSecondary} href="/api/admin/users/import/template">
              {t.template}
            </a>
          </div>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="import-file">
              {t.file}
            </label>
            <input id="import-file" type="file" accept=".csv,.txt,text/csv" onChange={pick} />
            {fileName && <span className={ui.hint}>{fileName}</span>}
          </div>
          {error && (
            <p role="alert" className={ui.alert}>
              {error}
            </p>
          )}
          <div>
            <button type="button" className={ui.btn} disabled={!csv || busy} onClick={check}>
              {busy && !preview ? t.checking : t.check}
            </button>
          </div>

          {preview && preview.errors.length > 0 && (
            <div role="alert" className={ui.stack}>
              <h2 className={ui.cardTitle}>{t.errTitle(preview.errors.length)}</h2>
              <div className={ui.tableWrap}>
                <table className={ui.table}>
                  <caption>{t.errors}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t.line}</th>
                      <th scope="col">{t.problem}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.errors.map((e, i) => (
                      <tr key={i}>
                        <td>{e.line}</td>
                        <td>{e.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {preview && preview.valid && (
            <div className={ui.stack}>
              <h2 className={ui.cardTitle} role="status">
                {t.okTitle(preview.count)}
              </h2>
              <div className={ui.tableWrap}>
                <table className={ui.table}>
                  <caption>{t.table}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t.line}</th>
                      <th scope="col">{t.employeeNumber}</th>
                      <th scope="col">{t.name}</th>
                      <th scope="col">{t.email}</th>
                      <th scope="col">{t.department}</th>
                      <th scope="col">{t.roles}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr key={r.line}>
                        <td>{r.line}</td>
                        <td>{r.employeeNumber}</td>
                        <td>
                          {r.firstName} {r.lastName}
                        </td>
                        <td>{r.email}</td>
                        <td>{r.department ?? fr.admin.common.none}</td>
                        <td>{r.roles.join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                <button type="button" className={ui.btn} disabled={busy} onClick={create}>
                  {busy ? t.creating : t.create(preview.count)}
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
