import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { decodeBase32, encodeBase32 } from '../../../../src/core/otp/base32.ts';
import { ascii } from '../../support/bytes.ts';
import { expectOk } from '../../support/result.ts';
import { RFC4648_BASE32_VECTORS } from './rfc-vectors.ts';

/** Caractères proches du base32, pour explorer longueurs, remplissage et caractères voisins. */
const NEAR_BASE32_CHARS = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ234567abcxyz=0189 -');

describe('encodeBase32', () => {
  it('suit les vecteurs de la RFC 4648 (§ 10)', () => {
    for (const { plain, encoded } of RFC4648_BASE32_VECTORS) {
      assert.equal(encodeBase32(ascii(plain)), encoded, JSON.stringify(plain));
    }
  });

  it('n\'écrit que l\'alphabet, par blocs complets de 8 caractères', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 64 }), (bytes) => {
        const encoded = encodeBase32(bytes);
        assert.match(encoded, /^[A-Z2-7]*=*$/);
        assert.equal(encoded.length % 8, 0);
      }),
    );
  });
});

describe('decodeBase32', () => {
  it('suit les vecteurs de la RFC 4648 (§ 10)', () => {
    for (const { plain, encoded } of RFC4648_BASE32_VECTORS) {
      assert.deepEqual(expectOk(decodeBase32(encoded)), ascii(plain), encoded);
    }
  });

  it('accepte les minuscules et l\'absence de remplissage', () => {
    assert.deepEqual(expectOk(decodeBase32('mzxw6ytboi')), ascii('foobar'));
    assert.deepEqual(expectOk(decodeBase32('MzXw6')), ascii('foo'));
  });

  it('ignore les bits de remplissage non nuls du dernier caractère', () => {
    // « f » = 01100110 : M (01100) puis Y (110|00). Z (110|01) ne diffère que par les 2 bits ignorés.
    assert.deepEqual(expectOk(decodeBase32('MZ')), ascii('f'));
  });

  it('refuse tout caractère hors alphabet', () => {
    for (const text of ['MZXW6YT1', 'MZXW6YT8', 'MZXW6YT0', 'MZ XW6YT', 'MZXW-6YT', 'MZ=XW6==', 'MZXW6YTÉ', 'MZXW6YT\u0000', 'MZXW6YT😀']) {
      assert.deepEqual(decodeBase32(text), { ok: false, error: 'caractere-invalide' }, JSON.stringify(text));
    }
  });

  it('ne convertit pas la casse Unicode : « ı », « ſ » et « K » ne valent pas « I », « S » et « k »', () => {
    // Une normalisation naïve par toUpperCase ou toLowerCase accepterait ces lettres.
    assert.equal('ı'.toUpperCase(), 'I');
    assert.equal('ſ'.toUpperCase(), 'S');
    assert.equal('\u212A'.toLowerCase(), 'k');
    for (const text of ['MZXW6YTBOı======', 'ſZXW6YTB', '\u212AZXW6YTB']) {
      assert.deepEqual(decodeBase32(text), { ok: false, error: 'caractere-invalide' }, JSON.stringify(text));
    }
  });

  it('refuse les longueurs qui ne correspondent à aucun nombre d\'octets', () => {
    for (const text of ['A', 'ABC', 'ABCDEF', 'ABCDEFGHA', 'ABCDEFGHABC']) {
      assert.deepEqual(decodeBase32(text), { ok: false, error: 'longueur-invalide' }, text);
    }
  });

  it('refuse un remplissage incomplet, superflu ou isolé', () => {
    for (const text of ['MY=', 'MY=====', 'MY=======', 'MZXW6YQ==', 'MZXW6YTB========', '=', '========']) {
      assert.deepEqual(decodeBase32(text), { ok: false, error: 'longueur-invalide' }, text);
    }
  });

  it('redonne les octets encodés, quels que soient la casse et le remplissage', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 256 }), fc.boolean(), fc.boolean(), (bytes, lowerCase, withoutPadding) => {
        let text = encodeBase32(bytes);
        text = lowerCase ? text.toLowerCase() : text;
        text = withoutPadding ? text.replace(/=+$/, '') : text;
        assert.deepEqual(expectOk(decodeBase32(text)), bytes);
      }),
    );
  });

  it('ne lève jamais d\'exception, et ce qu\'il accepte se réencode sans perte', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.string({ unit: 'binary' }), fc.string({ unit: fc.constantFrom(...NEAR_BASE32_CHARS) })),
        (text) => {
          const result = decodeBase32(text);
          if (result.ok) {
            assert.deepEqual(expectOk(decodeBase32(encodeBase32(result.value))), result.value);
          }
        },
      ),
    );
  });
});
