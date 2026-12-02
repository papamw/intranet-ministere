/** Formats d'affichage : dates jj/mm/aaaa, fuseau Africa/Dakar (ENF-07). */
const TZ = 'Africa/Dakar';
const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeZone: TZ });
const dateTime = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: TZ,
});
const longDate = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: TZ,
});
const dayOnly = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', timeZone: TZ });
const monthShort = new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: TZ });

export const formatDate = (iso: string | Date) => date.format(new Date(iso));
export const formatDateTime = (iso: string | Date) => dateTime.format(new Date(iso));
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** « Jeudi 5 novembre 2026 » */
export const formatLongDate = (d: Date = new Date()) => capitalize(longDate.format(d));
/** Pastille d'agenda : « 06 » et « NOV ». */
export const dayParts = (isoDay: string) => {
  const d = new Date(`${isoDay}T12:00:00Z`);
  return { day: dayOnly.format(d), month: monthShort.format(d).replace('.', '').toUpperCase() };
};

const UNITS = ['o', 'Ko', 'Mo', 'Go'];
/** « 1,2 Mo » */
export function formatSize(bytes: number): string {
  let n = bytes;
  let u = 0;
  while (n >= 1024 && u < UNITS.length - 1) {
    n /= 1024;
    u++;
  }
  const digits = u === 0 || n >= 10 ? 0 : 1;
  return `${n.toLocaleString('fr-FR', { maximumFractionDigits: digits })} ${UNITS[u]}`;
}
