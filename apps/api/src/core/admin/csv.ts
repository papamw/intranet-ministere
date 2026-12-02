/** Lecture et écriture de CSV (RFC 4180), sans dépendance. Séparateur détecté à la lecture ; « ; » à l'écriture (Excel en français). */

export type Delimiter = ',' | ';' | '\t';

/** Le séparateur le plus fréquent de la première ligne, hors guillemets. */
export function detectDelimiter(text: string): Delimiter {
  const first = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  let best: Delimiter = ';';
  let max = 0;
  for (const d of [';', ',', '\t'] as const) {
    let count = 0;
    let quoted = false;
    for (const c of first) {
      if (c === '"') quoted = !quoted;
      else if (c === d && !quoted) count++;
    }
    if (count > max) {
      max = count;
      best = d;
    }
  }
  return best;
}

/** Lignes de champs. Les lignes entièrement vides sont ignorées. Un guillemet non fermé lève une erreur. */
export function parseCsv(input: string, delimiter: Delimiter = detectDelimiter(input)): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = 0;
  const endRow = () => {
    row.push(field);
    field = '';
    if (row.some((f) => f.trim() !== '')) rows.push(row);
    row = [];
  };
  while (i < text.length) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else field += c;
    i++;
  }
  if (quoted) throw new Error('Guillemet non fermé dans le fichier.');
  if (field !== '' || row.length) endRow();
  return rows;
}

/**
 * Une cellule qui commence par =, +, -, @, tabulation ou retour chariot serait interprétée comme une formule par un
 * tableur : on la neutralise avec une apostrophe (injection CSV).
 */
export const safeCell = (value: unknown): string => {
  const s = value === null || value === undefined ? '' : String(value);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
};

const quote = (s: string, delimiter: string) =>
  /["\r\n]/.test(s) || s.includes(delimiter) ? '"' + s.replace(/"/g, '""') + '"' : s;

/** CSV avec BOM UTF-8 (Excel) et fins de ligne CRLF. */
export function toCsv(rows: unknown[][], delimiter: Delimiter = ';'): string {
  const body = rows.map((r) => r.map((c) => quote(safeCell(c), delimiter)).join(delimiter));
  return '\uFEFF' + body.join('\r\n') + '\r\n';
}
