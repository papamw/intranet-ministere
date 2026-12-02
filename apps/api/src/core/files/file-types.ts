/**
 * Types de fichiers que le serveur sait vérifier (ES-05 : contrôle du type réel).
 *
 * La liste blanche de l'administrateur (`files.allowed_extensions`) dit ce qui est permis ; cette table dit comment
 * le vérifier. Une extension permise mais absente d'ici est refusée : le serveur ne prend pas un fichier dont il ne
 * peut pas confirmer le type.
 */

/** Familles des filtres de la page Partage de données (EF-31). */
export type FileFamily =
  | 'document'
  | 'spreadsheet'
  | 'presentation'
  | 'data'
  | 'image'
  /** Installateurs et archives de logiciels (catalogue d'outils, ES-06) : jamais admis par la liste blanche générale. */
  | 'software';

export interface KnownType {
  /** Type MIME attendu après détection par signature ; `text` = pas de signature, contenu texte exigé. */
  detected: string | 'text';
  /** Type servi au téléchargement (jamais celui envoyé par le navigateur). */
  contentType: string;
  family: FileFamily;
}

const OOXML = 'application/vnd.openxmlformats-officedocument';
const ODF = 'application/vnd.oasis.opendocument';

export const KNOWN_TYPES: Record<string, KnownType> = {
  pdf: { detected: 'application/pdf', contentType: 'application/pdf', family: 'document' },
  docx: {
    detected: `${OOXML}.wordprocessingml.document`,
    contentType: `${OOXML}.wordprocessingml.document`,
    family: 'document',
  },
  odt: { detected: `${ODF}.text`, contentType: `${ODF}.text`, family: 'document' },
  txt: { detected: 'text', contentType: 'text/plain; charset=utf-8', family: 'document' },
  xlsx: {
    detected: `${OOXML}.spreadsheetml.sheet`,
    contentType: `${OOXML}.spreadsheetml.sheet`,
    family: 'spreadsheet',
  },
  ods: { detected: `${ODF}.spreadsheet`, contentType: `${ODF}.spreadsheet`, family: 'spreadsheet' },
  pptx: {
    detected: `${OOXML}.presentationml.presentation`,
    contentType: `${OOXML}.presentationml.presentation`,
    family: 'presentation',
  },
  odp: {
    detected: `${ODF}.presentation`,
    contentType: `${ODF}.presentation`,
    family: 'presentation',
  },
  csv: { detected: 'text', contentType: 'text/csv; charset=utf-8', family: 'data' },
  zip: { detected: 'application/zip', contentType: 'application/zip', family: 'data' },
  png: { detected: 'image/png', contentType: 'image/png', family: 'image' },
  jpg: { detected: 'image/jpeg', contentType: 'image/jpeg', family: 'image' },
  jpeg: { detected: 'image/jpeg', contentType: 'image/jpeg', family: 'image' },
  // Logiciels : un module doit les demander explicitement (`ReceiveOptions.extensions`).
  exe: {
    detected: 'application/x-msdownload',
    contentType: 'application/vnd.microsoft.portable-executable',
    family: 'software',
  },
  msi: { detected: 'application/x-cfb', contentType: 'application/x-msi', family: 'software' },
  '7z': {
    detected: 'application/x-7z-compressed',
    contentType: 'application/x-7z-compressed',
    family: 'software',
  },
  deb: {
    detected: 'application/x-deb',
    contentType: 'application/vnd.debian.binary-package',
    family: 'software',
  },
  rpm: { detected: 'application/x-rpm', contentType: 'application/x-rpm', family: 'software' },
  iso: {
    detected: 'application/x-iso9660-image',
    contentType: 'application/x-iso9660-image',
    family: 'software',
  },
};

/** Extensions des logiciels, que seul un module qui les demande peut recevoir. */
export const SOFTWARE_EXTENSIONS = Object.entries(KNOWN_TYPES)
  .filter(([, t]) => t.family === 'software')
  .map(([ext]) => ext);

/** Extensions de chaque famille, pour filtrer une liste (EF-31). */
export const extensionsOf = (family: FileFamily): string[] =>
  Object.entries(KNOWN_TYPES)
    .filter(([, t]) => t.family === family)
    .map(([ext]) => ext);

/** Extension en minuscules, sans le point ; vide s'il n'y en a pas. */
export function extensionOf(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

/**
 * Nettoie un nom d'origine pour l'affichage et l'en-tête de téléchargement : pas de chemin, pas de caractère de
 * contrôle, longueur bornée. Il n'est jamais utilisé comme nom de stockage.
 */
export function cleanName(name: string): string {
  const base = (name.split(/[\\/]/).pop() ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"]/g, '')
    .trim();
  if (base.length <= 200) return base;
  const ext = extensionOf(base);
  return ext ? `${base.slice(0, 199 - ext.length)}.${ext}` : base.slice(0, 200);
}

/** Un échantillon de texte ne contient pas d'octet nul (les fichiers binaires en ont presque toujours). */
export const looksLikeText = (sample: Uint8Array): boolean => !sample.includes(0);
