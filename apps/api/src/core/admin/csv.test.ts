import { describe, expect, it } from 'vitest';
import { detectDelimiter, parseCsv, safeCell, toCsv } from './csv.js';

describe('CSV', () => {
  it('détecte le séparateur et lit les guillemets, les doubles guillemets et les sauts de ligne', () => {
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a,b,c')).toBe(',');
    expect(detectDelimiter('a\tb\tc')).toBe('\t');
    expect(detectDelimiter('"a;b",c,d')).toBe(',');
    expect(parseCsv('﻿nom;texte\r\n"DIOP";"il dit ""oui"";\nsuite"\r\nFALL;x\r\n\r\n')).toEqual([
      ['nom', 'texte'],
      ['DIOP', 'il dit "oui";\nsuite'],
      ['FALL', 'x'],
    ]);
  });

  it('refuse un guillemet non fermé', () => {
    expect(() => parseCsv('a;"b\nc;d')).toThrow(/Guillemet/);
  });

  it('neutralise les formules des tableurs à l’écriture (injection CSV)', () => {
    for (const bad of ['=1+1', '+SUM(A1)', '-2', '@cmd', '\tx'])
      expect(safeCell(bad).startsWith("'")).toBe(true);
    expect(safeCell('Awa')).toBe('Awa');
    expect(safeCell(null)).toBe('');
  });

  it('écrit avec BOM, guillemets si besoin, et relit ce qu’il a écrit', () => {
    const rows = [
      ['a;b', 'dit "x"', 'ligne\nsuivante', '=cmd'],
      ['1', '', '3', '4'],
    ];
    const out = toCsv(rows);
    expect(out.startsWith('﻿')).toBe(true);
    expect(parseCsv(out)).toEqual([
      ['a;b', 'dit "x"', 'ligne\nsuivante', "'=cmd"],
      ['1', '', '3', '4'],
    ]);
  });
});
