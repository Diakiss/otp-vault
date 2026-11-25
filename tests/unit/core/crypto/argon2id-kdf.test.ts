import assert from 'node:assert/strict';
import { argon2Sync } from 'node:crypto';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { argon2idKdf } from '../../../../src/core/crypto/argon2id-kdf.ts';
import { ascii } from '../../support/bytes.ts';
import { ARGON2ID_REFERENCE_VECTORS, RFC9106_ARGON2ID } from './vectors.ts';

const KEY_LENGTH = 32;

describe('argon2idKdf', () => {
  it('donne les vecteurs de l\'implémentation de référence d\'Argon2, 256 Mio compris', async () => {
    assert.equal(ARGON2ID_REFERENCE_VECTORS.length, 8);
    for (const vector of ARGON2ID_REFERENCE_VECTORS) {
      const { memoryKiB, iterations, parallelism } = vector;
      const key = await argon2idKdf.derive(ascii(vector.password), ascii(vector.salt), { memoryKiB, iterations, parallelism });
      assert.equal(Buffer.from(key).toString('hex'), vector.hashHex, `m=${memoryKiB} t=${iterations} p=${parallelism}`);
    }
  });

  it('a pour référence indépendante l\'Argon2 de Node, lui-même vérifié par la RFC 9106', () => {
    const tag = argon2Sync('argon2id', {
      message: RFC9106_ARGON2ID.password,
      nonce: RFC9106_ARGON2ID.salt,
      secret: RFC9106_ARGON2ID.secret,
      associatedData: RFC9106_ARGON2ID.associatedData,
      memory: RFC9106_ARGON2ID.memoryKiB,
      passes: RFC9106_ARGON2ID.iterations,
      parallelism: RFC9106_ARGON2ID.parallelism,
      tagLength: KEY_LENGTH,
    });
    assert.equal(tag.toString('hex'), RFC9106_ARGON2ID.tagHex);
  });

  it('coïncide avec l\'Argon2 de Node sur des paramètres tirés au hasard', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Mot de passe non vide : hash-wasm refuse le vide (test suivant), et le domaine exige 14 caractères.
        fc.uint8Array({ minLength: 1, maxLength: 64 }),
        fc.uint8Array({ minLength: 8, maxLength: 32 }),
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 0, max: 64 }),
        async (password, salt, parallelism, iterations, extraKiB) => {
          // Argon2 exige au moins 8 Kio par voie de calcul.
          const memoryKiB = 8 * parallelism + extraKiB;
          const key = await argon2idKdf.derive(password, salt, { memoryKiB, iterations, parallelism });
          const reference = argon2Sync('argon2id', {
            message: password,
            nonce: salt,
            memory: memoryKiB,
            passes: iterations,
            parallelism,
            tagLength: KEY_LENGTH,
          });
          assert.deepEqual(Buffer.from(key), reference);
        },
      ),
      { numRuns: 30 },
    );
  });

  it('refuse une phrase de passe vide, que le domaine ne laisse de toute façon jamais passer', async () => {
    await assert.rejects(argon2idKdf.derive(new Uint8Array(0), ascii('sel de test'), { memoryKiB: 64, iterations: 1, parallelism: 1 }));
  });

  it('rend une clé de 32 octets, sur un tampon qui n\'appartient qu\'à elle', async () => {
    const key = await argon2idKdf.derive(ascii('phrase de passe'), ascii('sel de test'), { memoryKiB: 64, iterations: 1, parallelism: 1 });
    assert.equal(key.length, KEY_LENGTH);
    assert.equal(key.byteOffset, 0);
    assert.equal(key.buffer.byteLength, KEY_LENGTH);
  });
});
