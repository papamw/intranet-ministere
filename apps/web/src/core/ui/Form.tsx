import { useId, type ReactNode } from 'react';
import ui from './ui.module.css';

interface Common {
  label: string;
  hint?: string;
  error?: string;
}

function describedBy(id: string, p: Common) {
  return [p.hint && `${id}-hint`, p.error && `${id}-error`].filter(Boolean).join(' ') || undefined;
}

function Messages({ id, hint, error }: { id: string } & Common) {
  return (
    <>
      {hint && (
        <span id={`${id}-hint`} className={ui.hint}>
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} className={ui.fieldError}>
          {error}
        </span>
      )}
    </>
  );
}

/** Champ texte accessible : étiquette visible, aide et erreur reliées au champ (EA-07). */
export function TextField(
  props: Common & {
    value: string;
    onChange(value: string): void;
    type?: string;
    autoComplete?: string;
    required?: boolean;
  },
) {
  const id = useId();
  return (
    <div className={ui.field}>
      <label className={ui.label} htmlFor={id}>
        {props.label}
      </label>
      <input
        id={id}
        className={ui.input}
        type={props.type ?? 'text'}
        value={props.value}
        required={props.required}
        autoComplete={props.autoComplete}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedBy(id, props)}
        onChange={(e) => props.onChange(e.target.value)}
      />
      <Messages id={id} {...props} />
    </div>
  );
}

export function SelectField(
  props: Common & {
    value: string;
    onChange(value: string): void;
    options: { value: string; label: string }[];
  },
) {
  const id = useId();
  return (
    <div className={ui.field}>
      <label className={ui.label} htmlFor={id}>
        {props.label}
      </label>
      <select
        id={id}
        className={ui.input}
        value={props.value}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedBy(id, props)}
        onChange={(e) => props.onChange(e.target.value)}
      >
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <Messages id={id} {...props} />
    </div>
  );
}

export function Checkbox(props: {
  label: ReactNode;
  checked: boolean;
  onChange(checked: boolean): void;
  disabled?: boolean;
  light?: boolean;
  describedBy?: string;
}) {
  return (
    <label className={`${ui.check} ${props.light ? ui.checkLight : ''}`}>
      <input
        type="checkbox"
        checked={props.checked}
        disabled={props.disabled}
        aria-describedby={props.describedBy}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      {props.label}
    </label>
  );
}

export function CheckGroup({
  legend,
  hint,
  children,
}: {
  legend: string;
  hint?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <fieldset className={ui.fieldset} aria-describedby={hint ? id : undefined}>
      <legend className={ui.legend}>{legend}</legend>
      <div className={ui.checks}>{children}</div>
      {hint && (
        <span id={id} className={ui.hint}>
          {hint}
        </span>
      )}
    </fieldset>
  );
}
