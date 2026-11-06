import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../core/api/client';
import { Checkbox, TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './news.module.css';
import type { PostDetail } from './types';

const t = fr.news.actions;
type Panel = 'publish' | 'reject' | 'restore' | 'delete' | null;
type Simple = 'submit' | 'withdraw' | 'archive' | 'restore' | 'correct';

const doneKey: Record<Simple, keyof typeof t.done> = {
  submit: 'submitted',
  withdraw: 'withdrawn',
  archive: 'archived',
  restore: 'restored',
  correct: 'corrected',
};

/** Date saisie (jour) → fin de journée, en ISO. */
const endOfDay = (day: string) => new Date(`${day}T23:59:59`).toISOString();

/**
 * Actions du circuit de validation proposées selon les capacités calculées par le serveur (`abilities`).
 * Le serveur vérifie de nouveau chaque action : l'interface ne fait que choisir ce qu'elle affiche (ES-03).
 */
export function PostActions({
  post,
  onChange,
  onMessage,
}: {
  post: PostDetail;
  onChange(next: PostDetail): void;
  onMessage(message: string | undefined): void;
}) {
  const navigate = useNavigate();
  const a = post.abilities;
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [fieldError, setFieldError] = useState<string>();
  // Panneau « Publier »
  const [publishAt, setPublishAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [pinned, setPinned] = useState(false);
  // Panneau « Refuser »
  const [reason, setReason] = useState('');

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    setFieldError(undefined);
    try {
      await work();
    } catch (e) {
      if (e instanceof ApiError) {
        setFieldError(e.fieldErrors[0]?.message);
        setError(e.fieldErrors.length ? undefined : e.message);
        return e;
      }
      setError(fr.errors.generic);
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  const simple = (action: Simple) =>
    run(async () => {
      const next = await api.post<PostDetail>(
        `/news/${post.id}/${action}`,
        action === 'restore' ? {} : undefined,
      );
      if (action === 'correct') {
        navigate(`/actualites/${next.id}/modifier`, { state: { message: t.done.corrected } });
        return;
      }
      onChange(next);
      onMessage(t.done[doneKey[action]]);
      setPanel(null);
    }).then((err) => {
      // La restauration d'une annonce expirée demande une nouvelle date de fin.
      if (action === 'restore' && err?.fieldErrors.some((f) => f.field === 'expiresAt'))
        setPanel('restore');
    });

  const pin = (value: boolean) =>
    run(async () => {
      onChange(await api.post<PostDetail>(`/news/${post.id}/pin`, { pinned: value }));
      onMessage(value ? t.done.pinned : t.done.unpinned);
    });

  const publish = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const body: Record<string, unknown> = { pinned };
      if (publishAt) body.publishAt = new Date(publishAt).toISOString();
      if (expiresAt) body.expiresAt = endOfDay(expiresAt);
      onChange(await api.post<PostDetail>(`/news/${post.id}/publish`, body));
      onMessage(t.done.published);
      setPanel(null);
    });
  };

  const reject = (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) {
      setFieldError(fr.news.rejectPanel.hint);
      return;
    }
    void run(async () => {
      onChange(await api.post<PostDetail>(`/news/${post.id}/reject`, { reason: reason.trim() }));
      onMessage(t.done.rejected);
      setPanel(null);
    });
  };

  const restoreWithDate = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      onChange(
        await api.post<PostDetail>(`/news/${post.id}/restore`, {
          expiresAt: expiresAt ? endOfDay(expiresAt) : null,
        }),
      );
      onMessage(t.done.restored);
      setPanel(null);
    });
  };

  const remove = () =>
    run(async () => {
      await api.delete(`/news/${post.id}`);
      navigate('/actualites/mes-publications');
    });

  const any = Object.values(a).some(Boolean);
  if (!any) return null;

  return (
    <div className={ui.stack}>
      <div role="alert">{error && <p className={ui.alert}>{error}</p>}</div>
      <div className={s.actionsBar}>
        {a.edit && (
          <button
            type="button"
            className={ui.btnSecondary}
            onClick={() => navigate(`/actualites/${post.id}/modifier`)}
          >
            {t.edit}
          </button>
        )}
        {a.submit && (
          <button
            type="button"
            className={ui.btn}
            disabled={busy}
            onClick={() => void simple('submit')}
          >
            {t.submit}
          </button>
        )}
        {a.withdraw && (
          <button
            type="button"
            className={ui.btnSecondary}
            disabled={busy}
            onClick={() => void simple('withdraw')}
          >
            {t.withdraw}
          </button>
        )}
        {a.publish && (
          <button
            type="button"
            className={ui.btn}
            aria-expanded={panel === 'publish'}
            onClick={() => setPanel(panel === 'publish' ? null : 'publish')}
          >
            {t.publish}
          </button>
        )}
        {a.reject && (
          <button
            type="button"
            className={ui.btnSecondary}
            aria-expanded={panel === 'reject'}
            onClick={() => setPanel(panel === 'reject' ? null : 'reject')}
          >
            {t.reject}
          </button>
        )}
        {a.pin && (
          <button
            type="button"
            className={ui.btnSecondary}
            disabled={busy}
            onClick={() => void pin(!post.pinned)}
          >
            {post.pinned ? t.unpin : t.pin}
          </button>
        )}
        {a.archive && (
          <button
            type="button"
            className={ui.btnSecondary}
            disabled={busy}
            onClick={() => void simple('archive')}
          >
            {t.archive}
          </button>
        )}
        {a.restore && (
          <button
            type="button"
            className={ui.btnSecondary}
            disabled={busy}
            onClick={() => void simple('restore')}
          >
            {t.restore}
          </button>
        )}
        {a.correct && (
          <button
            type="button"
            className={ui.btnSecondary}
            disabled={busy}
            onClick={() => void simple('correct')}
          >
            {t.correct}
          </button>
        )}
        {a.delete &&
          (panel === 'delete' ? (
            <>
              <button
                type="button"
                className={ui.btn}
                disabled={busy}
                onClick={() => void remove()}
              >
                {t.confirmDelete}
              </button>
              <button type="button" className={ui.btnSecondary} onClick={() => setPanel(null)}>
                {t.cancel}
              </button>
            </>
          ) : (
            <button type="button" className={ui.btnSecondary} onClick={() => setPanel('delete')}>
              {t.delete}
            </button>
          ))}
      </div>

      {panel === 'publish' && (
        <form className={s.panel} onSubmit={publish} aria-label={fr.news.publishPanel.title}>
          <TextField
            label={fr.news.publishPanel.publishAt}
            type="datetime-local"
            value={publishAt}
            onChange={setPublishAt}
            hint={fr.news.publishPanel.hint}
          />
          <TextField
            label={fr.news.publishPanel.expiresAt}
            type="date"
            value={expiresAt}
            onChange={setExpiresAt}
            error={fieldError}
          />
          <Checkbox label={fr.news.publishPanel.pinned} checked={pinned} onChange={setPinned} />
          <div className={ui.row}>
            <button type="submit" className={ui.btn} disabled={busy}>
              {fr.news.publishPanel.confirm}
            </button>
            <button type="button" className={ui.btnSecondary} onClick={() => setPanel(null)}>
              {t.cancel}
            </button>
          </div>
        </form>
      )}

      {panel === 'reject' && (
        <form className={s.panel} onSubmit={reject} aria-label={fr.news.rejectPanel.title}>
          <TextField
            label={fr.news.rejectPanel.reason}
            value={reason}
            onChange={setReason}
            hint={fr.news.rejectPanel.hint}
            error={fieldError}
          />
          <div className={ui.row}>
            <button type="submit" className={ui.btn} disabled={busy}>
              {fr.news.rejectPanel.confirm}
            </button>
            <button type="button" className={ui.btnSecondary} onClick={() => setPanel(null)}>
              {t.cancel}
            </button>
          </div>
        </form>
      )}

      {panel === 'restore' && (
        <form className={s.panel} onSubmit={restoreWithDate} aria-label={t.restore}>
          <TextField
            label={fr.news.publishPanel.expiresAt}
            type="date"
            value={expiresAt}
            onChange={setExpiresAt}
            error={fieldError}
          />
          <div className={ui.row}>
            <button type="submit" className={ui.btn} disabled={busy}>
              {t.restore}
            </button>
            <button type="button" className={ui.btnSecondary} onClick={() => setPanel(null)}>
              {t.cancel}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
