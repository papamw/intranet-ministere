import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError, api } from '../../core/api/client';
import { useApi } from '../../core/api/useApi';
import { useCan } from '../../core/auth/AuthContext';
import { TextField } from '../../core/ui/Form';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import { Head } from './Head';
import { Loadable } from './Loadable';
import s from './training.module.css';
import { frDate, hhmm, toInstant, toLocal } from './time';
import type { CourseDetail, TrainingSession } from './types';

const t = fr.training;

/** Détail d'une formation : informations, sessions, inscription (FOR-02, FOR-03) et gestion (FOR-04). */
export function CourseDetailPage() {
  const { id } = useParams();
  return <Detail id={id ?? ''} />;
}

function Detail({ id }: { id: string }) {
  const { state, reload } = useApi<CourseDetail>('/training/courses/' + id);
  const manage = useCan('training.manage');
  const [error, setError] = useState('');

  async function act(path: string) {
    setError('');
    try {
      await api.post(path);
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
      reload();
    }
  }

  return (
    <Loadable state={state} reload={reload}>
      {(course) => (
        <div className={ui.stack}>
          <Head title={course.title} subtitle={course.theme || undefined} />
          <p>
            <Link to="/formations">{t.course.back}</Link>
            {manage && (
              <>
                {' · '}
                <Link to={'/formations/' + course.id + '/modifier'}>{t.course.edit}</Link>
              </>
            )}
          </p>
          <section className={ui.card} aria-label={course.title}>
            <p>{course.description}</p>
            <dl className={s.meta}>
              <div>
                <dt className={ui.vh}>{t.course.mode}</dt>
                <dd>{t.mode[course.mode]}</dd>
              </div>
              {course.duration && (
                <div>
                  <dt>{t.course.duration}</dt>
                  <dd>{course.duration}</dd>
                </div>
              )}
              {course.location && (
                <div>
                  <dt>{t.course.location}</dt>
                  <dd>{course.location}</dd>
                </div>
              )}
              {course.instructor && (
                <div>
                  <dt>{t.course.instructor}</dt>
                  <dd>{course.instructor}</dd>
                </div>
              )}
              {course.audience && (
                <div>
                  <dt>{t.course.audience}</dt>
                  <dd>{course.audience}</dd>
                </div>
              )}
            </dl>
          </section>
          {error && (
            <p role="alert" className={ui.alert}>
              {error}
            </p>
          )}
          <h2>{t.course.sessions}</h2>
          {course.sessions.length === 0 ? (
            <p className={ui.muted}>{t.course.noSessions}</p>
          ) : (
            <ul className={s.list}>
              {course.sessions.map((session) => (
                <li key={session.id}>
                  <SessionCard session={session} manage={manage} act={act} onChanged={reload} />
                </li>
              ))}
            </ul>
          )}
          {manage && <SessionForm courseId={course.id} onSaved={reload} />}
        </div>
      )}
    </Loadable>
  );
}

function SessionCard({
  session,
  manage,
  act,
  onChanged,
}: {
  session: TrainingSession;
  manage: boolean;
  act(path: string): void;
  onChanged(): void;
}) {
  const day = frDate(session.startsAt);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const mine = session.mine;
  const canEnroll = (session.state === 'open' || session.state === 'full') && !mine;
  const canLeave =
    !!mine &&
    (mine.status === 'enrolled' || mine.status === 'waitlist') &&
    new Date(session.deadline) > new Date();
  return (
    <article
      className={`${ui.card} ${session.state === 'cancelled' ? s.cancelled : ''}`}
      aria-label={t.session.forSession(day)}
    >
      <h3 className={ui.cardTitle}>
        {t.session.period(day, hhmm(session.startsAt), hhmm(session.endsAt))}
      </h3>
      <div className={s.meta}>
        <span className={ui.pill}>{t.session.state[session.state]}</span>
        <span>{t.session.places(session.taken, session.capacity)}</span>
        {session.waiting > 0 && <span>{t.session.waiting(session.waiting)}</span>}
        <span>{t.session.deadline(frDate(session.deadline))}</span>
      </div>
      {mine && (
        <p>
          <strong>
            {mine.status === 'enrolled' && t.session.enrolledBadge}
            {mine.status === 'waitlist' && t.session.waitlistBadge(mine.position ?? 1)}
            {mine.status === 'present' && t.session.presentBadge}
            {mine.status === 'absent' && t.session.absentBadge}
          </strong>
        </p>
      )}
      <div className={ui.row}>
        {canEnroll && (
          <button
            type="button"
            className={ui.btn}
            aria-label={
              session.state === 'full' ? t.session.waitlistFor(day) : t.session.enrollFor(day)
            }
            onClick={() => act('/training/sessions/' + session.id + '/enroll')}
          >
            {session.state === 'full' ? t.session.enrollWaitlist : t.session.enroll}
          </button>
        )}
        {canLeave && (
          <button
            type="button"
            className={ui.btnSecondary}
            aria-label={t.session.unenrollFor(day)}
            onClick={() => act('/training/sessions/' + session.id + '/unenroll')}
          >
            {t.session.unenroll}
          </button>
        )}
        {manage && (
          <>
            <Link
              className={ui.btnSecondary}
              to={'/formations/sessions/' + session.id + '/inscrits'}
              aria-label={t.manage.enrollees(day)}
            >
              {fr.training.enrollees.title}
            </Link>
            {session.state !== 'cancelled' && (
              <>
                <button
                  type="button"
                  className={ui.btnSecondary}
                  aria-label={t.manage.editSession(day)}
                  onClick={() => setEditing(!editing)}
                >
                  {t.manage.edit}
                </button>
                {confirming ? (
                  <>
                    <button
                      type="button"
                      className={ui.btn}
                      onClick={() => act('/training/sessions/' + session.id + '/cancel')}
                    >
                      {t.manage.confirmCancel}
                    </button>
                    <button
                      type="button"
                      className={ui.btnSecondary}
                      onClick={() => setConfirming(false)}
                    >
                      {t.manage.keep}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={ui.btnSecondary}
                    aria-label={t.manage.cancelSession(day)}
                    onClick={() => setConfirming(true)}
                  >
                    {t.manage.cancel}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
      {manage && editing && (
        <SessionForm
          session={session}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
        />
      )}
    </article>
  );
}

/** Ajout d'une session (FOR-02) ou modification : heures saisies en heure de Dakar (UTC+0). */
function SessionForm({
  courseId,
  session,
  onSaved,
}: {
  courseId?: string;
  session?: TrainingSession;
  onSaved(): void;
}) {
  const [startsAt, setStartsAt] = useState(session ? toLocal(session.startsAt) : '');
  const [endsAt, setEndsAt] = useState(session ? toLocal(session.endsAt) : '');
  const [deadline, setDeadline] = useState(session ? toLocal(session.deadline) : '');
  const [capacity, setCapacity] = useState(session ? String(session.capacity) : '');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const title = session ? t.manage.editSession(frDate(session.startsAt)) : t.manage.addSession;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!startsAt) found.startsAt = t.manage.required;
    if (!endsAt) found.endsAt = t.manage.required;
    if (!deadline) found.deadline = t.manage.required;
    if (!Number.isInteger(Number(capacity)) || Number(capacity) < 1)
      found.capacity = t.manage.required;
    if (startsAt && endsAt && endsAt <= startsAt) found.endsAt = t.manage.endAfterStart;
    if (startsAt && deadline && deadline > startsAt) found.deadline = t.manage.deadlineBeforeStart;
    setFieldErrors(found);
    setError('');
    if (Object.keys(found).length) return;
    const body = {
      startsAt: toInstant(startsAt),
      endsAt: toInstant(endsAt),
      deadline: toInstant(deadline),
      capacity: Number(capacity),
    };
    try {
      if (session) await api.patch('/training/sessions/' + session.id, body);
      else await api.post('/training/courses/' + courseId + '/sessions', body);
      if (!session) {
        setStartsAt('');
        setEndsAt('');
        setDeadline('');
        setCapacity('');
      }
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.errors.generic);
    }
  }

  return (
    <form className={ui.card} onSubmit={submit} noValidate aria-label={title}>
      <h3 className={ui.cardTitle}>{title}</h3>
      <TextField
        label={t.manage.startsAt}
        type="datetime-local"
        value={startsAt}
        onChange={setStartsAt}
        error={fieldErrors.startsAt}
        required
      />
      <TextField
        label={t.manage.endsAt}
        type="datetime-local"
        value={endsAt}
        onChange={setEndsAt}
        error={fieldErrors.endsAt}
        required
      />
      <TextField
        label={t.manage.deadline}
        type="datetime-local"
        value={deadline}
        onChange={setDeadline}
        error={fieldErrors.deadline}
        required
      />
      <TextField
        label={t.manage.capacity}
        type="number"
        value={capacity}
        onChange={setCapacity}
        error={fieldErrors.capacity}
        required
      />
      {error && (
        <p role="alert" className={ui.alert}>
          {error}
        </p>
      )}
      <div>
        <button type="submit" className={ui.btn}>
          {session ? t.manage.save : t.manage.addSession}
        </button>
      </div>
    </form>
  );
}
