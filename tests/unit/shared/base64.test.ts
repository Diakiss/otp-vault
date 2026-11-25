import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { decodeBase64, encodeBase64 } from '../../../src/shared/base64.ts';
import { ascii } from '../support/bytes.ts';
import { expectOk } from '../support/result.ts';

/** RFC 4648, § 10. */
const RFC4648_BASE64_VECTORS = [
  ['', ''],
  ['f', 'Zg=='],
  ['fo', 'Zm8='],
  ['foo', 'Zm9v'],
  ['foob', 'Zm9vYg=='],
  ['fooba', 'Zm9vYmE='],
  ['foobar', 'Zm9vYmFy'],
] as const;
const NEAR_BASE64_CHARS = Array.from('ABCDabcd0189+/=-_ ');

describe('encodeBase64', () => {
  it('suit les vecteurs de la RFC 4648 (§ 10)', () => {
    for (const [plain, encoded] of RFC4648_BASE64_VECTORS) {
      assert.equal(encodeBase64(ascii(plain)), encoded, plain);
    }
  });

  it('écrit exactement ce qu\'écrit Buffer, et se relit à l\'identique', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 256 }), (bytes) => {
        const encoded = encodeBase64(bytes);
        assert.equal(encoded, Buffer.from(bytes).toString('base64'));
        assert.deepEqual(expectOk(decodeBase64(encoded)), bytes);
      }),
    );
  });
});

describe('decodeBase64', () => {
  it('suit les vecteurs de la RFC 4648 (§ 10)', () => {
    for (const [plain, encoded] of RFC4648_BASE64_VECTORS) {
      assert.deepEqual(expectOk(decodeBase64(encoded)), ascii(plain), encoded);
    }
  });

  it('accepte l\'absence de remplissage', () => {
    assert.deepEqual(expectOk(decodeBase64('Zg')), ascii('f'));
    assert.deepEqual(expectOk(decodeBase64('Zm8')), ascii('fo'));
    assert.deepEqual(expectOk(decodeBase64('Zm9vYg')), ascii('foob'));
  });

  it('refuse les caractères hors alphabet, dont ceux de base64url et les espaces', () => {
    for (const text of ['Zm9v-A==', 'Zm9v_A==', 'Zm9 v', 'Zm9v\n', ' Zm9v', 'Zm9v!', 'Zm9vé===']) {
      assert.deepEqual(decodeBase64(text), { ok: false, error: 'base64-invalide' }, JSON.stringify(text));
    }
  });

  it('refuse les longueurs et les remplissages impossibles', () => {
    for (const text of ['Z', 'Zm9vY', 'Zg=', 'Zg===', 'Zm8==', '=', '====', 'Zm9v=', 'Z===']) {
      assert.deepEqual(decodeBase64(text), { ok: false, error: 'base64-invalide' }, text);
    }
  });

  it('redonne les octets encodés par Buffer, avec ou sans remplissage', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 256 }), fc.boolean(), (bytes, withoutPadding) => {
        const encoded = Buffer.from(bytes).toString('base64');
        assert.deepEqual(expectOk(decodeBase64(withoutPadding ? encoded.replace(/=+$/, '') : encoded)), bytes);
      }),
    );
  });

  it('ne lève jamais d\'exception, et ce qu\'il accepte se réencode sans perte', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.string({ unit: 'binary' }), fc.string({ unit: fc.constantFrom(...NEAR_BASE64_CHARS) })),
        (text) => {
          const result = decodeBase64(text);
          if (result.ok) {
            assert.deepEqual(expectOk(decodeBase64(Buffer.from(result.value).toString('base64'))), result.value);
          }
        },
      ),
    );
  });
});
