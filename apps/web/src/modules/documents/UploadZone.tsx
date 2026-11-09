import { useId, useRef, useState, type DragEvent } from 'react';
import { api, ApiError } from '../../core/api/client';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { AccessChooser, emptyChoice, type AccessChoice } from './AccessChooser';
import s from './documents.module.css';
import type { AccessLevel } from './types';

const t = fr.documents.drop;

type ItemState =
  | { kind: 'waiting' }
  | { kind: 'sending'; progress: number }
  | { kind: 'conflict' }
  | { kind: 'done'; replaced: boolean }
  | { kind: 'error'; message: string };

interface Item {
  key: string;
  file: File;
  state: ItemState;
}

/**
 * Dépôt par glisser-déposer ou sélecteur (EF-32). Le niveau d'accès est choisi avant l'envoi ; un nom déjà présent
 * dans le dossier demande confirmation et devient une nouvelle version (EF-36). Le fichier n'est visible des autres
 * qu'après l'analyse antivirus (EF-34).
 */
export function UploadZone({
  spaceId,
  folderId,
  where,
  levels,
  onUploaded,
}: {
  spaceId: string;
  folderId: string | null;
  where: string;
  levels: AccessLevel[];
  onUploaded(): void;
}) {
  const inputId = useId();
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [choice, setChoice] = useState<AccessChoice>(emptyChoice);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const update = (key: string, state: ItemState) =>
    setItems((list) => list.map((i) => (i.key === key ? { ...i, state } : i)));

  function add(files: FileList | null) {
    if (!files?.length) return;
    setError(undefined);
    setItems((list) => [
      ...list.filter((i) => i.state.kind !== 'done'),
      ...[...files].map((file) => ({
        key: `${file.name}-${file.size}-${Math.random()}`,
        file,
        state: { kind: 'waiting' } as ItemState,
      })),
    ]);
  }

  async function send(item: Item, replace: boolean) {
    const form = new FormData();
    if (folderId) form.append('folderId', folderId);
    if (!replace) form.append('accessLevel', choice.level);
    if (choice.level === 'restricted' && !replace) {
      form.append('restrictedUsers', choice.users.map((u) => u.id).join(','));
      form.append('restrictedDepartments', choice.departments.map((d) => d.id).join(','));
    }
    if (replace) form.append('replace', 'true');
    form.append('file', item.file); // le fichier en dernier : les champs arrivent avant lui
    update(item.key, { kind: 'sending', progress: 0 });
    try {
      await api.upload(`/documents/spaces/${spaceId}/files`, form, (p) =>
        update(item.key, { kind: 'sending', progress: p }),
      );
      update(item.key, { kind: 'done', replaced: replace });
      onUploaded();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && !replace) {
        const existing = (e.body as { existingId?: string } | null)?.existingId;
        update(item.key, existing ? { kind: 'conflict' } : { kind: 'error', message: e.message });
      } else {
        update(item.key, {
          kind: 'error',
          message: e instanceof ApiError ? e.message : fr.errors.generic,
        });
      }
    }
  }

  async function sendAll() {
    const waiting = items.filter((i) => i.state.kind === 'waiting');
    if (!waiting.length) return setError(t.noFile);
    if (!choice.level) return setError(t.noLevel);
    setError(undefined);
    setBusy(true);
    for (const item of waiting) await send(item, false);
    setBusy(false);
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    add(e.dataTransfer.files);
  };

  return (
    <section
      id="deposer"
      className={`${s.drop} ${over ? s.dropActive : ''}`}
      aria-labelledby={titleId}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <div className={s.dropHead}>
        <div className={ui.stack}>
          <h2 id={titleId} className={s.dropTitle}>
            {t.title}
          </h2>
          <span className={s.small}>{t.text}</span>
          <span className={s.small}>{t.folderHint(where)}</span>
        </div>
        <div>
          <input
            ref={inputRef}
            id={inputId}
            className={ui.vh}
            type="file"
            multiple
            aria-label={t.label}
            onChange={(e) => {
              add(e.target.files);
              e.target.value = '';
            }}
          />
          <button type="button" className={ui.btn} onClick={() => inputRef.current?.click()}>
            {t.browse}
          </button>
        </div>
      </div>

      {items.length > 0 && (
        <>
          <ul className={s.queue} aria-live="polite">
            {items.map((i) => (
              <li key={i.key}>
                <strong>{i.file.name}</strong>
                {i.state.kind === 'sending' && (
                  <progress
                    max={1}
                    value={i.state.progress}
                    aria-label={`${t.sending} ${i.file.name}`}
                  />
                )}
                {i.state.kind === 'done' && (
                  <span className={s.small}>{i.state.replaced ? t.replaced : t.sent}</span>
                )}
                {i.state.kind === 'error' && (
                  <span className={ui.fieldError}>{i.state.message}</span>
                )}
                {i.state.kind === 'conflict' && (
                  <span className={ui.row}>
                    <span>{t.conflict(i.file.name)}</span>
                    <button
                      type="button"
                      className={ui.btnSecondary}
                      onClick={() => void send(i, true)}
                    >
                      {t.replace}
                    </button>
                    <button
                      type="button"
                      className={ui.btnSecondary}
                      onClick={() => setItems((l) => l.filter((x) => x.key !== i.key))}
                    >
                      {t.skip}
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          <AccessChooser
            levels={levels}
            value={choice}
            onChange={setChoice}
            error={error === t.noLevel ? error : undefined}
          />
          <div role="alert">
            {error && error !== t.noLevel && <p className={ui.alert}>{error}</p>}
          </div>
          <div>
            <button type="button" className={ui.btn} disabled={busy} onClick={() => void sendAll()}>
              {busy ? t.sending : t.send}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
