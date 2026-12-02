import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { useOptionalProfile } from '../../core/auth/AuthContext';
import { formatDate } from '../../core/format';
import { TextField } from '../../core/ui/Form';
import { Pagination } from '../../core/ui/Pagination';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import {
  AccessPill,
  DownloadIcon,
  downloadUrl,
  ExtBadge,
  FolderBadge,
  formatSize,
  Head,
  Loadable,
  StatusTag,
} from './common';
import s from './documents.module.css';
import { UploadZone } from './UploadZone';
import type { Listing, SortKey, Space } from './types';

const t = fr.documents;
const FAMILIES = ['all', 'document', 'spreadsheet', 'presentation', 'data'] as const;
const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'type', label: 'Type' },
  { key: 'name', label: t.columns.name },
  { key: 'size', label: t.columns.size },
  { key: 'owner', label: t.columns.owner },
  { key: 'updatedAt', label: t.columns.updatedAt },
  { key: 'access', label: t.columns.access },
];
/** Sens par défaut d'une colonne : les plus récents et les plus gros d'abord. */
const defaultOrder = (k: SortKey) => (k === 'updatedAt' || k === 'size' ? 'desc' : 'asc');

/** Bibliothèque : espaces, fil d'Ariane, filtres par type, tableau trié et paginé (EF-30, EF-31), dépôt (EF-32). */
export function Library() {
  const { spaceId } = useParams();
  const spaces = useApi<{ items: Space[] }>('/documents/spaces');

  return (
    <Loadable state={spaces.state} reload={spaces.reload}>
      {({ items }) => {
        if (!spaceId) {
          // Par défaut : l'espace de la direction de l'agent, sinon le premier.
          const first = items.find((x) => x.mine) ?? items[0];
          return first ? (
            <Navigate to={`/documents/espaces/${first.id}`} replace />
          ) : (
            <p className={ui.muted}>{t.empty}</p>
          );
        }
        return <SpaceView spaces={items} spaceId={spaceId} />;
      }}
    </Loadable>
  );
}

function SpaceView({ spaces, spaceId }: { spaces: Space[]; spaceId: string }) {
  const profile = useOptionalProfile();
  const notice = (useLocation().state as { message?: string } | null)?.message;
  const [params, setParams] = useSearchParams();
  const folderId = params.get('dossier');
  const type = params.get('type') ?? 'all';
  const sort = (params.get('tri') as SortKey | null) ?? 'updatedAt';
  const order = params.get('ordre') ?? defaultOrder(sort);
  const page = Number(params.get('page') ?? 1);

  const query = new URLSearchParams({ type, sort, order, page: String(page) });
  if (folderId) query.set('folderId', folderId);
  const listing = useApi<Listing>(`/documents/spaces/${spaceId}/files?${query}`);

  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in changes)) next.delete('page');
    setParams(next);
  };
  const space = spaces.find((x) => x.id === spaceId);

  return (
    <div className={s.page}>
      <Head title={t.title} subtitle={t.subtitle}>
        {space?.canContribute && (
          <a className={ui.btn} href="#deposer">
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
              <path d="M12 16V5m0 0l-4 4m4-4l4 4M5 19h14" />
            </svg>
            {t.upload}
          </a>
        )}
      </Head>

      <div role="status">{notice && <p className={ui.success}>{notice}</p>}</div>

      <div className={s.layout}>
        <nav className={s.tree} aria-label={t.spacesLabel}>
          <span className={s.treeLabel} aria-hidden="true">
            {t.spaces}
          </span>
          {spaces.map((x) => (
            <Link
              key={x.id}
              to={`/documents/espaces/${x.id}`}
              aria-current={x.id === spaceId ? 'page' : undefined}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              </svg>
              {x.name}
            </Link>
          ))}
        </nav>

        <div className={s.content}>
          <Loadable state={listing.state} reload={listing.reload}>
            {(data) => (
              <>
                <nav aria-label="Fil d’Ariane">
                  <ol className={s.crumbs}>
                    <li>{t.root}</li>
                    <li>
                      {data.breadcrumb.length ? (
                        <Link to={`/documents/espaces/${spaceId}`}>{data.space.name}</Link>
                      ) : (
                        <span aria-current="page">{data.space.name}</span>
                      )}
                    </li>
                    {data.breadcrumb.map((b, i) => (
                      <li key={b.id}>
                        {i === data.breadcrumb.length - 1 ? (
                          <span aria-current="page">{b.name}</span>
                        ) : (
                          <Link to={`/documents/espaces/${spaceId}?dossier=${b.id}`}>{b.name}</Link>
                        )}
                      </li>
                    ))}
                  </ol>
                </nav>

                <div className={s.chips} role="group" aria-label={t.filtersLabel}>
                  {FAMILIES.map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={s.chip}
                      aria-pressed={type === f}
                      onClick={() => set({ type: f === 'all' ? null : f })}
                    >
                      {t.families[f]}
                    </button>
                  ))}
                </div>

                {data.space.canContribute && (
                  <NewFolder spaceId={spaceId} parentId={folderId} onCreated={listing.reload} />
                )}

                <FilesTable
                  data={data}
                  spaceId={spaceId}
                  sort={sort}
                  order={order}
                  onSort={(k) =>
                    set({
                      tri: k,
                      ordre: sort === k ? (order === 'asc' ? 'desc' : 'asc') : defaultOrder(k),
                    })
                  }
                  visitor={!profile}
                />
                {data.total > data.pageSize && (
                  <Pagination
                    page={data.page}
                    pageSize={data.pageSize}
                    total={data.total}
                    onChange={(p) => set({ page: String(p) })}
                  />
                )}

                {data.space.canContribute && (
                  <UploadZone
                    key={`${spaceId}-${folderId ?? ''}`}
                    spaceId={spaceId}
                    folderId={folderId}
                    where={[data.space.name, ...data.breadcrumb.map((b) => b.name)].join(' › ')}
                    levels={data.space.accessLevels}
                    onUploaded={listing.reload}
                  />
                )}
              </>
            )}
          </Loadable>
        </div>
      </div>
    </div>
  );
}

function FilesTable({
  data,
  spaceId,
  sort,
  order,
  onSort,
  visitor,
}: {
  data: Listing;
  spaceId: string;
  sort: SortKey;
  order: string;
  onSort(k: SortKey): void;
  visitor: boolean;
}) {
  const showFolders = data.page === 1;
  if (data.items.length === 0 && (!showFolders || data.folders.length === 0)) {
    return <p className={`${ui.card} ${ui.muted}`}>{visitor ? t.emptyVisitor : t.empty}</p>;
  }
  return (
    <div className={s.tableWrap}>
      <table className={s.table}>
        <caption className={ui.vh}>{t.tableCaption(data.space.name)}</caption>
        <thead>
          <tr>
            {COLUMNS.map((c) => (
              <th
                key={c.key}
                scope="col"
                aria-sort={
                  sort === c.key ? (order === 'asc' ? 'ascending' : 'descending') : undefined
                }
              >
                <button
                  type="button"
                  className={s.sortButton}
                  onClick={() => onSort(c.key)}
                  aria-label={t.sortBy(c.label)}
                >
                  {c.label}
                  {sort === c.key && <span aria-hidden="true">{order === 'asc' ? '▲' : '▼'}</span>}
                </button>
              </th>
            ))}
            <th scope="col">
              <span className={ui.vh}>{t.columns.actions}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {showFolders &&
            data.folders.map((f) => (
              <tr key={f.id}>
                <td>
                  <FolderBadge />
                </td>
                <td>
                  <span className={s.nameText}>
                    <Link to={`/documents/espaces/${spaceId}?dossier=${f.id}`}>{f.name}</Link>
                    <span className={s.small}>{t.folder}</span>
                  </span>
                </td>
                <td />
                <td />
                <td>{formatDate(f.updatedAt)}</td>
                <td />
                <td />
              </tr>
            ))}
          {data.items.map((f) => (
            <tr key={f.id}>
              <td>
                <ExtBadge ext={f.extension} />
              </td>
              <td>
                <span className={s.nameText}>
                  <Link to={`/documents/fichiers/${f.id}`}>{f.name}</Link>
                  <StatusTag status={f.status} />
                </span>
              </td>
              <td>{formatSize(f.size)}</td>
              <td>{f.owner.name}</td>
              <td>{formatDate(f.updatedAt)}</td>
              <td>
                <AccessPill level={f.accessLevel} />
              </td>
              <td>
                {f.available && (
                  <a
                    className={s.iconButton}
                    href={downloadUrl(f.id)}
                    download
                    aria-label={t.downloadNamed(f.name)}
                  >
                    <DownloadIcon />
                  </a>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NewFolder({
  spaceId,
  parentId,
  onCreated,
}: {
  spaceId: string;
  parentId: string | null;
  onCreated(): void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api.post(`/documents/spaces/${spaceId}/folders`, { name, parentId });
      setName('');
      setOpen(false);
      onCreated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div>
        <button type="button" className={ui.btnSecondary} onClick={() => setOpen(true)}>
          {t.folders.create}
        </button>
      </div>
    );
  }
  return (
    <form className={`${ui.card} ${ui.form}`} onSubmit={submit} noValidate>
      <TextField label={t.folders.name} value={name} onChange={setName} error={error} required />
      <div className={ui.row}>
        <button type="submit" className={ui.btn} disabled={busy || !name.trim()}>
          {t.folders.createSubmit}
        </button>
        <button type="button" className={ui.btnSecondary} onClick={() => setOpen(false)}>
          {t.detail.cancel}
        </button>
      </div>
    </form>
  );
}
