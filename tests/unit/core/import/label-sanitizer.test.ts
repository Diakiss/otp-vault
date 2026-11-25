import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { accountLabels, MAX_LABEL_LENGTH, sanitizeLabel } from '../../../../src/core/import/label-sanitizer.ts';

/** Caractères qui ne doivent jamais subsister dans un libellé. */
const FORBIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\u115F\u1160\u2800\u3164\uFFA0]/u;

function codePoint(char: string): string {
  return `U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`;
}

describe('sanitizeLabel', () => {
  it('laisse intact un libellé ordinaire, accents, écritures et émojis compris', () => {
    for (const text of ['ExampleMail', 'prénom.nom@exemple.fr', 'Société Générale', '日本語のサービス', 'مصرف', '🔐 Coffre']) {
      assert.equal(sanitizeLabel(text), text);
    }
  });

  it('supprime les caractères d\'inversion du sens d\'écriture', () => {
    // Le caractère RLO ferait s'afficher « moc.lapyap » à l'envers, donc comme « paypal.com ».
    assert.equal(sanitizeLabel('\u202Emoc.lapyap'), 'moc.lapyap');
    for (const control of ['\u061C', '\u200E', '\u200F', '\u202A', '\u202B', '\u202C', '\u202D', '\u202E', '\u2066', '\u2067', '\u2068', '\u2069']) {
      assert.equal(sanitizeLabel(`a${control}b`), 'ab', codePoint(control));
    }
  });

  it('supprime les caractères de contrôle, invisibles, privés et les lettres vides', () => {
    const hidden = ['\u0000', '\u0007', '\u001B', '\u007F', '\u009B', '\u00AD', '\u200B', '\u200C', '\u200D', '\u2060', '\uFEFF', '\uE000', '\uD800', '\u115F', '\u1160', '\u2800', '\u3164', '\uFFA0'];
    for (const char of hidden) {
      assert.equal(sanitizeLabel(`a${char}b`), 'ab', codePoint(char));
    }
  });

  it('remplace tabulations et sauts de ligne par une espace, et regroupe les espaces', () => {
    assert.equal(sanitizeLabel('  Example\t\tMail\r\nCorp\u2028Ltd\u00A0\u3000! '), 'Example Mail Corp Ltd !');
  });

  it('normalise en NFC, même quand la suppression rapproche une lettre de son accent', () => {
    assert.equal(sanitizeLabel('e\u0301'), 'é');
    assert.equal(sanitizeLabel('e\u200B\u0301'), 'é');
  });

  it('tronque au-delà de 100 caractères, sans couper un émoji', () => {
    const label = sanitizeLabel('😀'.repeat(150));
    assert.equal(Array.from(label).length, MAX_LABEL_LENGTH);
    assert.ok(label.endsWith('😀…'));
    assert.equal(sanitizeLabel('a'.repeat(MAX_LABEL_LENGTH)), 'a'.repeat(MAX_LABEL_LENGTH));
    assert.equal(sanitizeLabel(`${'a'.repeat(98)} bcd`), `${'a'.repeat(98)}…`);
  });

  it('ne laisse rien d\'interdit, reste court et ne change plus une fois appliqué', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 300 }), (text) => {
        const label = sanitizeLabel(text);
        assert.doesNotMatch(label, FORBIDDEN);
        assert.doesNotMatch(label, /\s\s|^\s|\s$/);
        assert.ok(Array.from(label).length <= MAX_LABEL_LENGTH);
        assert.equal(label.normalize('NFC'), label);
        assert.equal(sanitizeLabel(label), label);
      }),
    );
  });
});

describe('accountLabels', () => {
  it('déduit l\'émetteur d\'un nom « Émetteur:compte » quand il manque', () => {
    assert.deepEqual(accountLabels('Acme:alice@exemple.fr', ''), { issuer: 'Acme', account: 'alice@exemple.fr' });
  });

  it('retire le préfixe qui répète l\'émetteur', () => {
    assert.deepEqual(accountLabels('Acme: alice', 'Acme'), { issuer: 'Acme', account: 'alice' });
  });

  it('garde un préfixe différent de l\'émetteur, qui peut signaler une usurpation', () => {
    assert.deepEqual(accountLabels('Banque:alice', 'Acme'), { issuer: 'Acme', account: 'Banque:alice' });
  });

  it('garde le nom entier s\'il ne contient pas de deux-points', () => {
    assert.deepEqual(accountLabels('alice', 'Acme'), { issuer: 'Acme', account: 'alice' });
    assert.deepEqual(accountLabels('alice', ''), { issuer: '', account: 'alice' });
  });

  it('nettoie les deux libellés avant de les comparer', () => {
    assert.deepEqual(accountLabels('Ac\u200Bme:alice', ' Acme\u202E'), { issuer: 'Acme', account: 'alice' });
  });
});
