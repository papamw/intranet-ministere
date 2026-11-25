/** Les heures s'affichent en UTC : Africa/Dakar est à UTC+0 toute l'année (ENF-07). */
export const frDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export const hhmm = (iso: string) => iso.slice(11, 16);
/** Champ « datetime-local » (`2030-03-04T09:00`) → instant UTC ; et inversement. */
export const toInstant = (local: string) => `${local}:00.000Z`;
export const toLocal = (iso: string) => iso.slice(0, 16);
