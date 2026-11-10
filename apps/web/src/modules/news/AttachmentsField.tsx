import { useId, useState } from 'react';
import { api, ApiError } from '../../core/api/client';
import { formatSize } from '../../core/format';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './news.module.css';
import type { Attachment, PostDetail } from './types';

const t = fr.news.editor.files;

/**
 * Image à la une et pièces jointes (EF-21, EF-22). Chaque fichier est envoyé tout de suite à la publication
 * existante ; l'analyse antivirus tourne ensuite et son état est affiché.
 */
export function AttachmentsField({ postId, initial }: { postId?: string; initial?: PostDetail }) {
  const imageInput = useId();
  const fileInput = useId();
  const [image, setImage] = useState<Attachment | null>(initial?.image ?? null);
  const [files, setFiles] = useState<Attachment[]>(initial?.attachments ?? []);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  if (!postId) {
    return (
      <fieldset className={ui.field}>
        <legend className={ui.label}>{t.title}</legend>
        <p className={ui.muted}>{t.saveFirst}</p>
      </fieldset>
    );
  }

  async function send(file: File, role: 'image' | 'attachment') {
    setError('');
    setMessage('');
    setBusy(file.name);
    try {
      const form = new FormData();
      form.append('file', file);
      const added = await api.upload<Attachment>(`/news/${postId}/attachments?role=${role}`, form);
      if (role === 'image') setImage(added);
      else setFiles((list) => [...list, added]);
      setMessage(t.added(added.name));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    } finally {
      setBusy(null);
    }
  }

  async function remove(a: Attachment) {
    setError('');
    try {
      await api.delete(`/news/${postId}/attachments/${a.id}`);
      if (a.role === 'image') setImage(null);
      else setFiles((list) => list.filter((x) => x.id !== a.id));
      setMessage(t.removed(a.name));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fr.errors.generic);
    }
  }

  const row = (a: Attachment) => (
    <li key={a.id} className={s.fileRow}>
      <span>
        {a.name} <span className={ui.muted}>({formatSize(a.size)})</span>
      </span>
      {a.scanStatus && <span className={ui.pill}>{t.status[a.scanStatus]}</span>}
      <button
        type="button"
        className={ui.btnSecondary}
        aria-label={t.remove(a.name)}
        onClick={() => void remove(a)}
      >
        {t.removeShort}
      </button>
    </li>
  );

  return (
    <fieldset className={ui.field} aria-busy={busy !== null}>
      <legend className={ui.label}>{t.title}</legend>
      <div role="status">{busy ? t.uploading(busy) : message}</div>
      <div role="alert">{error && <p className={ui.alert}>{error}</p>}</div>

      <div className={ui.field}>
        <label className={ui.label} htmlFor={imageInput}>
          {t.image}
        </label>
        <p className={ui.muted}>{t.imageHint}</p>
        {image && <ul className={s.attachmentList}>{row(image)}</ul>}
        <input
          id={imageInput}
          type="file"
          accept=".png,.jpg,.jpeg,image/png,image/jpeg"
          aria-label={t.chooseImage}
          disabled={busy !== null}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void send(f, 'image');
          }}
        />
      </div>

      <div className={ui.field}>
        <label className={ui.label} htmlFor={fileInput}>
          {t.attachments}
        </label>
        <p className={ui.muted}>{t.attachmentsHint}</p>
        {files.length === 0 ? (
          <p className={ui.muted}>{t.none}</p>
        ) : (
          <ul className={s.attachmentList}>{files.map(row)}</ul>
        )}
        <input
          id={fileInput}
          type="file"
          aria-label={t.chooseFile}
          disabled={busy !== null}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void send(f, 'attachment');
          }}
        />
      </div>
    </fieldset>
  );
}
