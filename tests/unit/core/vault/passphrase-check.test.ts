import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { checkPassphrase, encodePassphrase, MAX_PASSPHRASE_LENGTH, passphraseLength } from '../../../../src/core/vault/passphrase.ts';
import { expectOk } from '../../support/result.ts';

describe('checkPassphrase', () => {
  it('applique les règles du coffre et rend la phrase en forme NFC', () => {
    const decomposed = `phrase de${String.fromCodePoint(0x301)}ja${String.fromCodePoint(0x300)} saisie`;
    assert.equal(expectOk(checkPassphrase(decomposed)), decomposed.normalize('NFC'));
    assert.deepEqual(checkPassphrase('a'.repeat(13)), { ok: false, error: 'phrase-trop-courte' });
    assert.deepEqual(checkPassphrase('a'.repeat(MAX_PASSPHRASE_LENGTH + 1)), { ok: false, error: 'phrase-trop-longue' });
    assert.deepEqual(checkPassphrase(`phrase de passe ${String.fromCodePoint(0xdc00)}`), { ok: false, error: 'phrase-invalide' });
  });

  it('donne exactement le verdict de encodePassphrase, dont les octets sont ceux de la phrase vérifiée (propriété)', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 40 }), (text) => {
        const checked = checkPassphrase(text);
        const encoded = encodePassphrase(text);
        if (checked.ok) {
          assert.deepEqual(expectOk(encoded), new TextEncoder().encode(checked.value));
        } else {
          assert.deepEqual(encoded, checked);
        }
      }),
      { numRuns: 500 },
    );
  });
});

describe('passphraseLength', () => {
  it('compte les caractères de la forme NFC : un émoji ou une lettre accentuée décomposée comptent pour un', () => {
    assert.equal(passphraseLength('🔐🔐'), 2);
    assert.equal(passphraseLength(`e${String.fromCodePoint(0x301)}`), 1);
    assert.equal(passphraseLength(''), 0);
  });
});
