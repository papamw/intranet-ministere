import sanitizeHtml from 'sanitize-html';

/**
 * Sous-ensemble sûr du texte riche (décision de la phase 2) : titres, gras, italique, listes, liens, citations.
 * Tout le reste est retiré : scripts, styles, images, formulaires, attributs d'événements, `javascript:`…
 * Appliqué avant l'enregistrement et avant l'affichage (ES-04).
 */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ['h2', 'h3', 'h4', 'p', 'br', 'strong', 'em', 'ul', 'ol', 'li', 'blockquote', 'a'],
  allowedAttributes: { a: ['href', 'rel'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    h1: 'h2',
    h5: 'h4',
    h6: 'h4',
    b: 'strong',
    i: 'em',
    a: (tagName, attribs) => ({ tagName, attribs: { ...attribs, rel: 'noopener noreferrer' } }),
  },
};

export const MAX_BODY_LENGTH = 50_000;

export function sanitizeBody(html: string): string {
  return sanitizeHtml(html, OPTIONS).trim();
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
};

/** Texte brut d'un HTML (extrait, future recherche). */
export function toPlainText(html: string): string {
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

export const excerptOf = (text: string, max = 220) =>
  text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
