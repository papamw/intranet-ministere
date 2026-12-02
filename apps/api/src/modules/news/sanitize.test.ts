import { describe, expect, it } from 'vitest';
import { excerptOf, sanitizeBody, toPlainText } from './sanitize.js';

describe('assainissement du texte riche (ES-04)', () => {
  it.each([
    ['script', '<p>Bonjour</p><script>alert(1)</script>'],
    ['attribut d’événement', '<p onclick="alert(1)">Bonjour</p>'],
    ['lien javascript:', '<a href="javascript:alert(1)">Bonjour</a>'],
    ['lien javascript: encodé', '<a href="jav&#x61;script:alert(1)">Bonjour</a>'],
    ['lien data:', '<a href="data:text/html;base64,PHNjcmlwdD4=">Bonjour</a>'],
    ['image avec onerror', '<p>Bonjour</p><img src=x onerror=alert(1)>'],
    ['iframe', '<p>Bonjour</p><iframe src="https://evil.example"></iframe>'],
    ['balise style', '<style>body{display:none}</style><p>Bonjour</p>'],
    ['formulaire', '<form action="https://evil.example"><input name="mdp"></form><p>Bonjour</p>'],
    ['svg', '<svg onload=alert(1)></svg><p>Bonjour</p>'],
    ['lien protocole relatif', '<a href="//evil.example/x">Bonjour</a>'],
  ])('neutralise : %s', (_name, html) => {
    const clean = sanitizeBody(html);
    expect(clean).not.toMatch(
      /<script|<style|<img|<iframe|<form|<input|<svg|onclick|onerror|onload|javascript:|data:|\/\/evil/i,
    );
    expect(toPlainText(clean)).toContain('Bonjour');
  });

  it('conserve le sous-ensemble sûr : titres, gras, italique, listes, liens, citations', () => {
    const html =
      '<h2>Titre</h2><p>Un <strong>mot</strong> et un <em>autre</em>.</p><ul><li>un</li></ul><ol><li>deux</li></ol><blockquote>Citation</blockquote><p><a href="https://exemple.sn/page">lien</a> <a href="mailto:dsi@exemple.sn">courriel</a></p>';
    const clean = sanitizeBody(html);
    for (const part of [
      '<h2>Titre</h2>',
      '<strong>mot</strong>',
      '<em>autre</em>',
      '<ul><li>un</li></ul>',
      '<ol><li>deux</li></ol>',
      '<blockquote>Citation</blockquote>',
      'href="https://exemple.sn/page"',
      'href="mailto:dsi@exemple.sn"',
    ]) {
      expect(clean).toContain(part);
    }
  });

  it('impose rel="noopener noreferrer" aux liens, même si le texte saisi en contient un autre', () => {
    expect(sanitizeBody('<a href="https://exemple.sn" rel="opener" target="_blank">x</a>')).toBe(
      '<a href="https://exemple.sn" rel="noopener noreferrer">x</a>',
    );
  });

  it('ramène les autres niveaux de titre au sous-ensemble et normalise gras et italique', () => {
    expect(sanitizeBody('<h1>A</h1><h5>B</h5><b>g</b><i>i</i>')).toBe(
      '<h2>A</h2><h4>B</h4><strong>g</strong><em>i</em>',
    );
  });

  it('retire les attributs de style et de classe', () => {
    expect(sanitizeBody('<p style="color:red" class="x" id="y">Texte</p>')).toBe('<p>Texte</p>');
  });

  it('extrait le texte brut (entités décodées, espaces réduits) et un extrait court', () => {
    expect(toPlainText('<p>Tom &amp; Jerry</p>\n<p>  deux   mots </p>')).toBe(
      'Tom & Jerry deux mots',
    );
    expect(excerptOf('a'.repeat(300))).toHaveLength(221);
    expect(excerptOf('court')).toBe('court');
  });
});
