import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encodePassphrase, MAX_PASSPHRASE_LENGTH, MIN_PASSPHRASE_LENGTH } from '../../../../src/core/vault/passphrase.ts';
import { ascii } from '../../support/bytes.ts';
import { expectOk } from '../../support/result.ts';

describe('encodePassphrase', () => {
  it('exige de 14 à 1 024 caractères', () => {
    assert.equal(MIN_PASSPHRASE_LENGTH, 14);
    assert.deepEqual(encodePassphrase('a'.repeat(13)), { ok: false, error: 'phrase-trop-courte' });
    assert.deepEqual(expectOk(encodePassphrase('a'.repeat(14))), ascii('a'.repeat(14)));
    assert.ok(encodePassphrase('a'.repeat(MAX_PASSPHRASE_LENGTH)).ok);
    assert.deepEqual(encodePassphrase('a'.repeat(MAX_PASSPHRASE_LENGTH + 1)), { ok: false, error: 'phrase-trop-longue' });
  });

  it('compte les caractères, pas les unités UTF-16 : 14 émojis suffisent, 13 non', () => {
    assert.ok(encodePassphrase('🔐'.repeat(14)).ok);
    assert.deepEqual(encodePassphrase('🔐'.repeat(13)), { ok: false, error: 'phrase-trop-courte' });
  });

  it('donne les mêmes octets pour une lettre accentuée composée ou décomposée (NFC)', () => {
    const composed = `phrase d${String.fromCodePoint(0xe9)}j${String.fromCodePoint(0xe0)} saisie`;
    const decomposed = `phrase de${String.fromCodePoint(0x301)}ja${String.fromCodePoint(0x300)} saisie`;
    assert.notEqual(composed, decomposed);
    assert.deepEqual(expectOk(encodePassphrase(decomposed)), expectOk(encodePassphrase(composed)));
  });

  it('refuse un demi-codet isolé, qui deviendrait U+FFFD en UTF-8', () => {
    assert.deepEqual(encodePassphrase(`phrase de passe ${String.fromCodePoint(0xd800)}`), { ok: false, error: 'phrase-invalide' });
  });

  it('garde les espaces : la phrase n\'est jamais rognée', () => {
    assert.deepEqual(expectOk(encodePassphrase('  phrase de passe  ')), ascii('  phrase de passe  '));
  });
});
