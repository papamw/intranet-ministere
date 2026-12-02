import { useEffect, useId, useState } from 'react';
import { api } from '../../core/api/client';
import { Checkbox, CheckGroup } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './documents.module.css';
import type { AccessLevel, Recipients } from './types';

const t = fr.documents;

export interface AccessChoice {
  level: AccessLevel | '';
  users: { id: string; name: string }[];
  departments: { id: string; name: string }[];
}

export const emptyChoice: AccessChoice = { level: '', users: [], departments: [] };

/**
 * Niveau d'accès d'un fichier (EF-33) et, pour « Restreint », la liste nommée : agents trouvés par recherche,
 * directions cochées. Le serveur revérifie tout.
 */
export function AccessChooser({
  levels,
  value,
  onChange,
  error,
}: {
  levels: AccessLevel[];
  value: AccessChoice;
  onChange(v: AccessChoice): void;
  error?: string;
}) {
  const name = useId();
  const errorId = useId();
  return (
    <div className={ui.stack}>
      <fieldset
        className={ui.fieldset}
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error ? true : undefined}
      >
        <legend className={ui.legend}>{t.drop.level}</legend>
        <div className={s.levels}>
          {levels.map((l) => (
            <label key={l} className={s.level}>
              <input
                type="radio"
                name={name}
                value={l}
                checked={value.level === l}
                onChange={() => onChange({ ...value, level: l })}
              />
              <span>
                <strong>{t.access[l]}</strong>
                <br />
                <span className={s.small}>{t.accessHelp[l]}</span>
              </span>
            </label>
          ))}
        </div>
        {error && (
          <span id={errorId} className={ui.fieldError}>
            {error}
          </span>
        )}
      </fieldset>
      {value.level === 'restricted' && <NamedList value={value} onChange={onChange} />}
    </div>
  );
}

function NamedList({ value, onChange }: { value: AccessChoice; onChange(v: AccessChoice): void }) {
  const inputId = useId();
  const hintId = useId();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Recipients | null>(null);

  // Directions au premier affichage ; agents dès deux lettres.
  useEffect(() => {
    let cancelled = false;
    const q = query.trim();
    const timer = setTimeout(
      () => {
        api
          .get<Recipients>(`/documents/recipients?q=${encodeURIComponent(q.length >= 2 ? q : '')}`)
          .then((r) => !cancelled && setFound(r))
          .catch(() => undefined);
      },
      q ? 250 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const chosen = new Set(value.users.map((u) => u.id));
  const suggestions = (found?.users ?? []).filter((u) => !chosen.has(u.id));

  return (
    <div className={ui.stack}>
      <span className={ui.label}>{t.restricted.legend}</span>
      {value.users.length > 0 ? (
        <ul className={s.tags}>
          {value.users.map((u) => (
            <li key={u.id} className={s.tag}>
              {u.name}
              <button
                type="button"
                onClick={() =>
                  onChange({ ...value, users: value.users.filter((x) => x.id !== u.id) })
                }
              >
                <span aria-hidden="true">×</span>
                <span className={ui.vh}>{t.restricted.remove(u.name)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        value.departments.length === 0 && <p className={s.small}>{t.restricted.none}</p>
      )}
      <div className={ui.field}>
        <label className={ui.label} htmlFor={inputId}>
          {t.restricted.search}
        </label>
        <input
          id={inputId}
          className={ui.input}
          type="search"
          value={query}
          aria-describedby={hintId}
          onChange={(e) => setQuery(e.target.value)}
        />
        <span id={hintId} className={ui.hint}>
          {t.restricted.searchHint}
        </span>
      </div>
      {query.trim().length >= 2 && suggestions.length > 0 && (
        <ul className={s.suggestions}>
          {suggestions.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                onClick={() => {
                  onChange({ ...value, users: [...value.users, { id: u.id, name: u.name }] });
                  setQuery('');
                }}
              >
                {/* Le nom accessible commence par le texte visible complété (WCAG 2.5.3). */}
                <span className={ui.vh}>{t.restricted.addPrefix} </span>
                {u.name}
                {u.department ? <span className={s.small}> · {u.department}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
      {found && found.departments.length > 0 && (
        <CheckGroup legend={t.restricted.departments}>
          {found.departments.map((d) => (
            <Checkbox
              key={d.id}
              light
              label={d.name}
              checked={value.departments.some((x) => x.id === d.id)}
              onChange={(on) =>
                onChange({
                  ...value,
                  departments: on
                    ? [...value.departments, d]
                    : value.departments.filter((x) => x.id !== d.id),
                })
              }
            />
          ))}
        </CheckGroup>
      )}
    </div>
  );
}
