import { describe, expect, it } from 'vitest';
import { cleanName, extensionOf, extensionsOf, looksLikeText } from './file-types.js';
import { contentDisposition } from './files.service.js';
import { parseReply } from './virus-scanner.js';

describe('types de fichiers (ES-05)', () => {
  it('extrait l’extension en minuscules, sans tenir compte d’un chemin', () => {
    expect(extensionOf('Rapport.PDF')).toBe('pdf');
    expect(extensionOf('archive.tar.zip')).toBe('zip');
    expect(extensionOf('C:\\Users\\x\\note.docx')).toBe('docx');
    expect(extensionOf('.bashrc')).toBe('');
    expect(extensionOf('sans-extension')).toBe('');
  });

  it('nettoie le nom d’origine : pas de chemin, pas de caractère de contrôle, longueur bornée', () => {
    expect(cleanName('../../etc/passwd')).toBe('passwd');
    expect(cleanName('a\u0000b\r\n"c".pdf')).toBe('abc.pdf');
    const long = `${'x'.repeat(300)}.xlsx`;
    expect(cleanName(long)).toHaveLength(200);
    expect(cleanName(long).endsWith('.xlsx')).toBe(true);
  });

  it('range les extensions par famille pour les filtres (EF-31)', () => {
    expect(extensionsOf('spreadsheet')).toEqual(['xlsx', 'ods']);
    expect(extensionsOf('presentation')).toEqual(['pptx', 'odp']);
    expect(extensionsOf('data')).toEqual(['csv', 'zip']);
  });

  it('reconnaît un contenu texte', () => {
    expect(looksLikeText(Buffer.from('nom;prénom\nDIOP;Awa\n'))).toBe(true);
    expect(looksLikeText(Buffer.from([0x4d, 0x5a, 0x00, 0x90]))).toBe(false);
  });
});

describe('en-tête de téléchargement', () => {
  it('donne un nom ASCII de repli et le nom UTF-8 encodé, sans guillemet injecté', () => {
    const h = contentDisposition('Note de service n°12 "final".pdf');
    expect(h.startsWith('attachment; ')).toBe(true);
    expect(h).toContain('filename="Note de service n_12 _final_.pdf"');
    expect(h).toContain("filename*=UTF-8''Note%20de%20service%20n%C2%B012%20%22final%22.pdf");
  });
});

describe('réponse de ClamAV', () => {
  it('lit « OK », « FOUND » et refuse le reste', () => {
    expect(parseReply('stream: OK')).toEqual({ infected: false });
    expect(parseReply('stream: Eicar-Test-Signature FOUND')).toEqual({
      infected: true,
      signature: 'Eicar-Test-Signature',
    });
    expect(() => parseReply('INSTREAM size limit exceeded. ERROR')).toThrow(/impossible/);
    expect(() => parseReply('')).toThrow(/réponse vide/);
  });
});
