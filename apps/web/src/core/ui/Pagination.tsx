import ui from './ui.module.css';

/** Pagination de tableau (EF-31 : pages de 25 lignes) : pages précédente et suivante, effectif total. */
export function Pagination(props: {
  page: number;
  pageSize: number;
  total: number;
  onChange(page: number): void;
}) {
  const pages = Math.max(1, Math.ceil(props.total / props.pageSize));
  return (
    <nav className={ui.pager} aria-label="Pagination">
      <span className={ui.muted} role="status">
        Page {props.page} sur {pages} · {props.total} résultat{props.total > 1 ? 's' : ''}
      </span>
      <div className={ui.row}>
        <button
          type="button"
          className={ui.btnSecondary}
          disabled={props.page <= 1}
          onClick={() => props.onChange(props.page - 1)}
        >
          Précédent
        </button>
        <button
          type="button"
          className={ui.btnSecondary}
          disabled={props.page >= pages}
          onClick={() => props.onChange(props.page + 1)}
        >
          Suivant
        </button>
      </div>
    </nav>
  );
}
