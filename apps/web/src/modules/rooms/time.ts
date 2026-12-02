/** Les heures s'affichent en UTC : Africa/Dakar est à UTC+0 toute l'année (ENF-07). */
export const today = () => new Date().toISOString().slice(0, 10);
export const hhmm = (iso: string) => iso.slice(11, 16);
export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const instant = (date: string, time: string) => `${date}T${time}:00.000Z`;
/** « jj/mm/aaaa » (ENF-07). */
export const frDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Créneaux de `step` minutes de `open` h à `close` h : « 08:00 », « 08:30 »… ; avec `end`, jusqu'à `close` h inclus. */
export function slots(open: number, close: number, step: number, end = false): string[] {
  const out: string[] = [];
  for (let m = open * 60; end ? m <= close * 60 : m < close * 60; m += step) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }
  return out;
}
