import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findSuspiciousCharacters } from '../../scripts/lib/source-hygiene.ts';

/** Caractère construit à partir de son code : ce test ne doit lui-même contenir aucun caractère invisible. */
function char(codePoint: number): string {
  return String.fromCodePoint(codePoint);
}

describe('findSuspiciousCharacters', () => {
  it('signale un caractère d\'inversion du sens d\'écriture, avec sa position', () => {
    const source = `const a = 1;\nconst b = '${char(0x202e)}abc';`;
    assert.deepEqual(findSuspiciousCharacters('x.ts', source), [{ file: 'x.ts', line: 2, column: 12, codePoint: 'U+202E' }]);
  });

  it('signale les caractères invisibles, de contrôle, les espaces spéciales et les lettres vides', () => {
    const codePoints = [
      0x0000, 0x0007, 0x007f, 0x0085, 0x00a0, 0x00ad, 0x061c, 0x115f, 0x200b, 0x200d, 0x200e, 0x2028, 0x2029, 0x202f,
      0x2066, 0x2800, 0x3000, 0x3164, 0xe000, 0xfeff, 0xffa0,
    ];
    for (const codePoint of codePoints) {
      assert.equal(findSuspiciousCharacters('x.ts', `a${char(codePoint)}b`).length, 1, codePoint.toString(16));
    }
  });

  it('accepte le texte ordinaire : espaces, tabulations, fins de ligne, accents, écritures et émojis', () => {
    const source = 'const libellé = "Société Générale – 日本語 – مصرف 🔐";\r\n\tlet x = 1; // commentaire\n';
    assert.deepEqual(findSuspiciousCharacters('x.ts', source), []);
  });

  it('accepte les séquences d\'échappement, qui restent visibles à la relecture', () => {
    assert.deepEqual(findSuspiciousCharacters('x.ts', String.raw`const rlo = '\u202E';`), []);
  });
});
