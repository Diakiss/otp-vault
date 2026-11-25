import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { AEAD_KEY_BYTES, IV_BYTES, importAeadKey, openBox, sealBox, TAG_BYTES } from '../../../../src/core/crypto/aead.ts';
import { systemRandom, type RandomSource } from '../../../../src/core/crypto/random.ts';
import { ascii, fromHex } from '../../support/bytes.ts';
import { expectOk } from '../../support/result.ts';
import { GCM_VECTORS } from './vectors.ts';

/** Source d'aléa qui impose l'IV d'un vecteur de test. */
function fixedIv(ivHex: string): RandomSource {
  return { bytes: () => fromHex(ivHex) };
}

function flipBit(bytes: Uint8Array<ArrayBuffer>, bit: number): Uint8Array<ArrayBuffer> {
  const copy = Uint8Array.from(bytes);
  const index = Math.floor(bit / 8) % copy.length;
  copy[index] = (copy[index] ?? 0) ^ (1 << (bit % 8));
  return copy;
}

const keyArbitrary = fc.uint8Array({ minLength: AEAD_KEY_BYTES, maxLength: AEAD_KEY_BYTES }).map((bytes) => Uint8Array.from(bytes));
const dataArbitrary = fc.uint8Array({ maxLength: 200 }).map((bytes) => Uint8Array.from(bytes));

describe('AES-256-GCM', () => {
  it('donne les cas de test 15 et 16 de la spécification GCM', async () => {
    for (const vector of GCM_VECTORS) {
      const key = await importAeadKey(fromHex(vector.keyHex));
      const aad = fromHex(vector.aadHex);
      const box = await sealBox(key, fromHex(vector.plaintextHex), aad, fixedIv(vector.ivHex));
      assert.equal(Buffer.from(box.ciphertext).toString('hex'), vector.ciphertextHex + vector.tagHex, vector.name);
      assert.deepEqual(expectOk(await openBox(key, box, aad)), fromHex(vector.plaintextHex), vector.name);
    }
  });

  it('tire un IV neuf de 12 octets à chaque chiffrement', async () => {
    const key = await importAeadKey(new Uint8Array(AEAD_KEY_BYTES).fill(9));
    const first = await sealBox(key, ascii('même texte'), ascii(''), systemRandom);
    const second = await sealBox(key, ascii('même texte'), ascii(''), systemRandom);
    assert.equal(first.iv.length, IV_BYTES);
    assert.notDeepEqual(first.iv, second.iv);
    assert.notDeepEqual(first.ciphertext, second.ciphertext);
    assert.equal(first.ciphertext.length, ascii('même texte').length + TAG_BYTES);
  });

  it('redonne le texte clair, quels que soient la clé, le texte et les données associées', async () => {
    await fc.assert(
      fc.asyncProperty(keyArbitrary, dataArbitrary, dataArbitrary, async (raw, plaintext, aad) => {
        const key = await importAeadKey(raw);
        const box = await sealBox(key, plaintext, aad, systemRandom);
        assert.deepEqual(expectOk(await openBox(key, box, aad)), plaintext);
      }),
      { numRuns: 50 },
    );
  });

  it('refuse toute modification de l\'IV, du chiffré ou des données associées', async () => {
    await fc.assert(
      fc.asyncProperty(keyArbitrary, dataArbitrary, dataArbitrary, fc.nat(), fc.constantFrom('iv', 'chiffre', 'aad'), async (raw, plaintext, aad, bit, part) => {
        const key = await importAeadKey(raw);
        const box = await sealBox(key, plaintext, aad, systemRandom);
        const result =
          part === 'iv'
            ? await openBox(key, { ...box, iv: flipBit(box.iv, bit) }, aad)
            : part === 'chiffre'
              ? await openBox(key, { ...box, ciphertext: flipBit(box.ciphertext, bit) }, aad)
              : await openBox(key, box, Uint8Array.from([...aad, bit % 256]));
        assert.deepEqual(result, { ok: false, error: 'authentification-echouee' });
      }),
      { numRuns: 100 },
    );
  });

  it('refuse le déchiffrement avec une autre clé', async () => {
    const box = await sealBox(await importAeadKey(new Uint8Array(AEAD_KEY_BYTES).fill(1)), ascii('secret'), ascii(''), systemRandom);
    const otherKey = await importAeadKey(new Uint8Array(AEAD_KEY_BYTES).fill(2));
    assert.deepEqual(await openBox(otherKey, box, ascii('')), { ok: false, error: 'authentification-echouee' });
  });

  it('importe une clé non extractible, de 32 octets exactement', async () => {
    const key = await importAeadKey(new Uint8Array(AEAD_KEY_BYTES));
    assert.equal(key.extractable, false);
    await assert.rejects(crypto.subtle.exportKey('raw', key));
    await assert.rejects(importAeadKey(new Uint8Array(16)), RangeError);
    await assert.rejects(importAeadKey(new Uint8Array(AEAD_KEY_BYTES + 1)), RangeError);
  });

  it('ne confond pas un défaut de programmation avec une étiquette invalide', async () => {
    const box = await sealBox(await importAeadKey(new Uint8Array(AEAD_KEY_BYTES)), ascii('x'), ascii(''), systemRandom);
    const encryptOnly = await crypto.subtle.importKey('raw', new Uint8Array(AEAD_KEY_BYTES), 'AES-GCM', false, ['encrypt']);
    await assert.rejects(openBox(encryptOnly, box, ascii('')), (error) => error instanceof DOMException && error.name === 'InvalidAccessError');
  });
});
