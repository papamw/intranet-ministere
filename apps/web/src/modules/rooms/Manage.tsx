import { useState, type FormEvent } from 'react';
import { ApiError, api } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { Checkbox, TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './rooms.module.css';
import type { Equipment, Room } from './types';

const t = fr.rooms;
const EQUIPMENT = Object.keys(t.equipment) as Equipment[];

/** Catalogue des salles (SAL-01), réservé aux gestionnaires. */
export function Manage() {
  const { state, reload } = useApi<{ items: Room[] }>('/rooms');
  const [name, setName] = useState('');
  const [building, setBuilding] = useState('');
  const [floor, setFloor] = useState('');
  const [capacity, setCapacity] = useState('');
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function add(e: FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (name.trim().length < 2) found.name = t.form.required;
    if (!building.trim()) found.building = t.form.required;
    if (!Number.isInteger(Number(capacity)) || Number(capacity) < 1)
      found.capacity = t.form.required;
    setFieldErrors(found);
    setError('');
    if (Object.keys(found).length) return;
    try {
      await api.post('/rooms', { name, building, floor, capacity: Number(capacity), equipment });
      setName('');
      setBuilding('');
      setFloor('');
      setCapacity('');
      setEquipment([]);
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }

  async function toggle(room: Room) {
    try {
      await api.patch(`/rooms/${room.id}`, { active: !room.active });
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }

  return (
    <div className={ui.stack}>
      <Head title={t.manage.title} subtitle={t.manage.subtitle} />
      <form className={ui.card} onSubmit={add} noValidate aria-label={t.manage.add}>
        <TextField
          label={t.manage.name}
          value={name}
          onChange={setName}
          error={fieldErrors.name}
          required
        />
        <TextField
          label={t.manage.building}
          value={building}
          onChange={setBuilding}
          error={fieldErrors.building}
          required
        />
        <TextField label={t.manage.floor} value={floor} onChange={setFloor} />
        <TextField
          label={t.manage.capacity}
          type="number"
          value={capacity}
          onChange={setCapacity}
          error={fieldErrors.capacity}
          required
        />
        <fieldset className={ui.fieldset}>
          <legend className={ui.legend}>{t.manage.equipment}</legend>
          {EQUIPMENT.map((q) => (
            <Checkbox
              key={q}
              label={t.equipment[q]}
              checked={equipment.includes(q)}
              onChange={(on) =>
                setEquipment(on ? [...equipment, q] : equipment.filter((x) => x !== q))
              }
            />
          ))}
        </fieldset>
        {error && (
          <p role="alert" className={ui.alert}>
            {error}
          </p>
        )}
        <div>
          <button type="submit" className={ui.btn}>
            {t.manage.add}
          </button>
        </div>
      </form>
      <Loadable state={state} reload={reload}>
        {({ items }) =>
          items.length === 0 ? (
            <p className={ui.muted}>{t.manage.empty}</p>
          ) : (
            <ul className={s.list}>
              {items.map((r) => (
                <li key={r.id}>
                  <article className={ui.card} aria-label={r.name}>
                    <h2 className={ui.cardTitle}>{r.name}</h2>
                    <p>
                      {r.building}
                      {r.floor && ` · ${r.floor}`} · {t.availability.capacity(r.capacity)}
                      {r.equipment.length > 0 &&
                        ` · ${r.equipment.map((q) => t.equipment[q]).join(', ')}`}
                    </p>
                    <p>
                      <span className={ui.pill}>
                        {r.active ? t.manage.active : t.manage.inactive}
                      </span>
                    </p>
                    <div>
                      <button
                        type="button"
                        className={ui.btnSecondary}
                        aria-label={
                          r.active
                            ? t.manage.deactivateRoom(r.name)
                            : t.manage.reactivateRoom(r.name)
                        }
                        onClick={() => toggle(r)}
                      >
                        {r.active ? t.manage.deactivate : t.manage.reactivate}
                      </button>
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )
        }
      </Loadable>
    </div>
  );
}
