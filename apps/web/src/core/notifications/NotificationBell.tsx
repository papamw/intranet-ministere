import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fr } from '../../i18n/fr';
import { api } from '../api/client';
import { formatDateTime } from '../format';
import s from './NotificationBell.module.css';

interface Notification {
  id: string;
  type: string;
  content: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}
interface NotificationPage {
  items: Notification[];
  total: number;
  unread: number;
}

const POLL_MS = 60_000;
const t = fr.notifications;

/** Cloche de notifications (EF-05) : compteur de non-lues, liste, marquage lu. */
export function NotificationBell() {
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const panelId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();

  const load = useCallback(async (full: boolean) => {
    try {
      const page = await api.get<NotificationPage>(`/notifications?pageSize=${full ? 10 : 1}`);
      setUnread(page.unread);
      if (full) setItems(page.items);
      setError(false);
    } catch {
      if (full) setError(true);
    }
  }, []);

  // Le compteur se rafraîchit toutes les minutes ; la liste se charge à l'ouverture.
  useEffect(() => {
    void load(false);
    const id = setInterval(() => void load(false), POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (open) void load(true);
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  async function openItem(n: Notification) {
    setOpen(false);
    if (!n.read) {
      setItems((cur) => cur.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setUnread((u) => Math.max(0, u - 1));
      try {
        await api.post(`/notifications/${n.id}/read`);
      } catch {
        void load(false);
      }
    }
    if (n.link?.startsWith('/')) navigate(n.link);
  }

  async function markAll() {
    setItems((cur) => cur.map((x) => ({ ...x, read: true })));
    setUnread(0);
    try {
      await api.post('/notifications/read-all');
    } catch {
      void load(true);
    }
  }

  return (
    <div className={s.wrap} ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={s.bell}
        aria-label={unread > 0 ? t.bellUnread(unread) : t.bell}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" />
        </svg>
        {unread > 0 && (
          <span className={s.badge} aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div id={panelId} className={s.panel}>
          <div className={s.head}>
            <h2 className={s.title}>{t.title}</h2>
            {unread > 0 && (
              <button type="button" className={s.markAll} onClick={() => void markAll()}>
                {t.markAll}
              </button>
            )}
          </div>
          {error ? (
            <p className={s.error} role="alert">
              {t.loadError}
            </p>
          ) : items.length === 0 ? (
            <p className={s.empty}>{t.empty}</p>
          ) : (
            <ul className={s.list}>
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className={`${s.item} ${n.read ? '' : s.itemUnread}`}
                    onClick={() => void openItem(n)}
                  >
                    <span className={s.itemType}>
                      {t.types[n.type] ?? n.type}
                      {n.read ? '' : ` · ${t.unread}`}
                    </span>
                    <span className={s.itemContent}>{n.content}</span>
                    <span className={s.itemDate}>{formatDateTime(n.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
