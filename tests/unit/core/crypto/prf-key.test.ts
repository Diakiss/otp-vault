import assert from 'node:assert/strict';
import { createDecipheriv, hkdfSync } from 'node:crypto';
import { describe, it } from 'node:test';
import { openBox, sealBox, TAG_BYTES } from '../../../../src/core/crypto/aead.ts';
import { derivePrfKey, PRF_SECRET_BYTES } from '../../../../src/core/crypto/prf-key.ts';
import type { RandomSource } from '../../../../src/core/crypto/random.ts';
import { ascii } from '../../support/bytes.ts';

/** Secret PRF synthétique : les octets 0 à 31. */
function secret(offset = 0): Uint8Array<ArrayBuffer> {
  return Uint8Array.from({ length: PRF_SECRET_BYTES }, (_, index) => (index + offset) & 0xff);
}

const FIXED_IV: RandomSource = { bytes: (length) => new Uint8Array(length).fill(7) };
const AAD = ascii('donnees associees');

describe('derivePrfKey (ADR-0015)', () => {
  it('dérive la clé AES-256-GCM par HKDF-SHA-256, avec un sel vide et l\'information « otp-vault/empreinte/v1 »', async () => {
    const plaintext = ascii('cle de donnees du coffre, 32 oct');
    const box = await sealBox(await derivePrfKey(secret()), plaintext, AAD, FIXED_IV);
    // Clé de référence calculée par Node, indépendamment de WebCrypto.
    const expected = Buffer.from(hkdfSync('sha256', secret(), new Uint8Array(0), 'otp-vault/empreinte/v1', 32));
    const tagStart = box.ciphertext.length - TAG_BYTES;
    const decipher = createDecipheriv('aes-256-gcm', expected, box.iv);
    decipher.setAAD(AAD);
    decipher.setAuthTag(box.ciphertext.subarray(tagStart));
    const opened = Buffer.concat([decipher.update(box.ciphertext.subarray(0, tagStart)), decipher.final()]);
    assert.deepEqual(new Uint8Array(opened), plaintext);
  });

  it('donne une clé non extractible de 256 bits, réservée au chiffrement', async () => {
    const key = await derivePrfKey(secret());
    assert.equal(key.extractable, false);
    assert.deepEqual([...key.usages].sort(), ['decrypt', 'encrypt']);
    assert.deepEqual(key.algorithm, { name: 'AES-GCM', length: 256 });
  });

  it('donne une autre clé pour un autre secret', async () => {
    const box = await sealBox(await derivePrfKey(secret()), ascii('contenu'), AAD, FIXED_IV);
    assert.deepEqual(await openBox(await derivePrfKey(secret(1)), box, AAD), { ok: false, error: 'authentification-echouee' });
    assert.equal((await openBox(await derivePrfKey(secret()), box, AAD)).ok, true);
  });

  it('refuse un secret qui ne fait pas 32 octets', async () => {
    for (const length of [0, 16, 31, 33, 64]) {
      await assert.rejects(derivePrfKey(new Uint8Array(length)), RangeError, `${length} octets`);
    }
  });
});
