import { useState, type ChangeEvent, type FormEvent } from 'react';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { CheckGroup, Checkbox, TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Loadable } from './Loadable';
import { SectionHead } from './SectionHead';

const t = fr.admin.settings;

type LogoStatus = 'pending' | 'clean' | 'infected' | 'error';
interface SettingsData {
  ministryName: string;
  sessionIdleMinutes: number;
  maxFileSizeMb: number;
  allowedExtensions: string[];
  availableExtensions: { extension: string; family: string }[];
  maxFileSizeCeilingMb: number;
  logo: { name: string; size: number; scanStatus: LogoStatus } | null;
}

/** Paramètres du noyau (EF-65) : identité, sessions, dépôts de fichiers, logo. */
export function SettingsSection() {
  const settings = useApi<SettingsData>('/admin/settings');
  return (
    <>
      <SectionHead title={t.title} subtitle={t.subtitle} />
      <Loadable state={settings.state} reload={settings.reload}>
        {(data) => <SettingsForm data={data} onChanged={settings.reload} />}
      </Loadable>
    </>
  );
}

function SettingsForm({ data, onChanged }: { data: SettingsData; onChanged(): void }) {
  const [name, setName] = useState(data.ministryName);
  const [idle, setIdle] = useState(String(data.sessionIdleMinutes));
  const [maxSize, setMaxSize] = useState(String(data.maxFileSizeMb));
  const [extensions, setExtensions] = useState<string[]>(data.allowedExtensions);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.patch('/admin/settings', {
        ministryName: name,
        sessionIdleMinutes: Number(idle),
        maxFileSizeMb: Number(maxSize),
        allowedExtensions: extensions,
      });
      setMessage(t.saved);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  const toggle = (ext: string, on: boolean) =>
    setExtensions((list) => (on ? [...new Set([...list, ext])] : list.filter((x) => x !== ext)));

  return (
    <>
      <form className={ui.card} onSubmit={save} aria-label={t.title}>
        <h2 className={ui.cardTitle}>{t.identity}</h2>
        <TextField label={t.ministryName} value={name} onChange={setName} required />

        <h2 className={ui.cardTitle}>{t.session}</h2>
        <TextField
          label={t.sessionIdle}
          hint={t.sessionIdleHint}
          type="number"
          value={idle}
          onChange={setIdle}
          required
        />

        <h2 className={ui.cardTitle}>{t.files}</h2>
        <TextField
          label={t.maxSize(data.maxFileSizeCeilingMb)}
          hint={t.maxSizeHint}
          type="number"
          value={maxSize}
          onChange={setMaxSize}
          required
        />
        <CheckGroup legend={t.extensions} hint={t.extensionsHint}>
          {data.availableExtensions.map((e) => (
            <Checkbox
              key={e.extension}
              label={`.${e.extension}`}
              checked={extensions.includes(e.extension)}
              onChange={(on) => toggle(e.extension, on)}
            />
          ))}
        </CheckGroup>

        {error && (
          <p role="alert" className={ui.alert}>
            {error}
          </p>
        )}
        {message && (
          <p role="status" className={ui.success}>
            {message}
          </p>
        )}
        <div>
          <button type="submit" className={ui.btn} disabled={busy}>
            {t.save}
          </button>
        </div>
      </form>
      <LogoCard logo={data.logo} onChanged={onChanged} />
    </>
  );
}

function LogoCard({ logo, onChanged }: { logo: SettingsData['logo']; onChanged(): void }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function upload(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const form = new FormData();
      form.append('file', file);
      await api.upload('/admin/settings/logo', form);
      setMessage(t.logoUploaded);
      setFile(null);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setError('');
    setMessage('');
    try {
      await api.delete('/admin/settings/logo');
      setMessage(t.logoRemoved);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }

  return (
    <section className={ui.card} aria-labelledby="settings-logo">
      <h2 id="settings-logo" className={ui.cardTitle}>
        {t.logo}
      </h2>
      <p>{t.logoHelp}</p>
      <p role="status">
        {logo ? t.logoCurrent(logo.name, t.logoStatus[logo.scanStatus]) : t.logoNone}
      </p>
      <form className={ui.stack} onSubmit={upload}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="settings-logo-file">
            {t.logoFile}
          </label>
          <input
            id="settings-logo-file"
            type="file"
            accept="image/png,image/jpeg"
            onChange={(e: ChangeEvent<HTMLInputElement>) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>
        {error && (
          <p role="alert" className={ui.alert}>
            {error}
          </p>
        )}
        {message && (
          <p role="status" className={ui.success}>
            {message}
          </p>
        )}
        <div className={ui.row}>
          <button type="submit" className={ui.btn} disabled={!file || busy}>
            {t.logoUpload}
          </button>
          {logo && (
            <button type="button" className={ui.btnSecondary} onClick={remove}>
              {t.logoRemove}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
