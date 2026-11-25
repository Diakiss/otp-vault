import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CURRENT_KDF_PARAMETERS, type KeyDerivation } from '../../../../src/core/crypto/kdf.ts';
import {
  deriveKeyEncryptionKey,
  newDataKey,
  newHeader,
  openPayload,
  sealPayload,
  unwrapDataKey,
  wrapDataKey,
} from '../../../../src/core/crypto/vault-cipher.ts';
import type { VaultEnvelope, VaultHeader } from '../../../../src/core/crypto/vault-envelope.ts';
import { ascii } from '../../support/bytes.ts';
import { expectOk } from '../../support/result.ts';
import { counterRandom, fastKdf } from '../vault/fakes.ts';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const PASSPHRASE = ascii('cheval correct pile agrafe');
const CONTENT = ascii('{"contenu":"de test"}');

/** Coffre scellé avec la dérivation rapide des tests. */
async function sealedVault(): Promise<{ readonly envelope: VaultEnvelope; readonly dataKey: Uint8Array<ArrayBuffer> }> {
  const random = counterRandom();
  const header = newHeader(random, CURRENT_KDF_PARAMETERS);
  const dataKey = newDataKey(random);
  const kek = await deriveKeyEncryptionKey(fastKdf, PASSPHRASE, header);
  const wrappedDek = await wrapDataKey(kek, header, dataKey, random);
  const payload = await sealPayload(dataKey, header, CONTENT, random);
  return { envelope: { header, wrappedDek, payload }, dataKey };
}

describe('newHeader', () => {
  it('tire un identifiant UUID v4 et un sel de 16 octets, tous différents d\'un coffre à l\'autre', () => {
    const random = counterRandom();
    const headers = Array.from({ length: 50 }, () => newHeader(random, CURRENT_KDF_PARAMETERS));
    for (const header of headers) {
      assert.match(header.vaultId, UUID_V4);
      assert.equal(header.salt.length, 16);
    }
    assert.equal(new Set(headers.map((header) => header.vaultId)).size, headers.length);
    assert.equal(new Set(headers.map((header) => Buffer.from(header.salt).toString('hex'))).size, headers.length);
  });

  it('garde l\'identifiant du coffre quand on le lui fournit', () => {
    const header = newHeader(counterRandom(), CURRENT_KDF_PARAMETERS, '6f0c2a4e-3b1d-4c5e-9f7a-0123456789ab');
    assert.equal(header.vaultId, '6f0c2a4e-3b1d-4c5e-9f7a-0123456789ab');
  });
});

describe('chaîne de clés : phrase de passe → KEK → DEK → contenu', () => {
  it('déchiffre la DEK avec la KEK de la bonne phrase, puis le contenu avec la DEK', async () => {
    const { envelope, dataKey } = await sealedVault();
    const kek = await deriveKeyEncryptionKey(fastKdf, PASSPHRASE, envelope.header);
    const unwrapped = expectOk(await unwrapDataKey(kek, envelope));
    assert.deepEqual(unwrapped, dataKey);
    assert.deepEqual(expectOk(await openPayload(unwrapped, envelope)), CONTENT);
  });

  it('refuse la DEK à une autre phrase de passe', async () => {
    const { envelope } = await sealedVault();
    const kek = await deriveKeyEncryptionKey(fastKdf, ascii('une autre phrase de passe'), envelope.header);
    assert.deepEqual(await unwrapDataKey(kek, envelope), { ok: false, error: 'phrase-incorrecte' });
  });

  it('refuse la DEK et le contenu dès que l\'en-tête a changé, même avec la bonne KEK et la bonne DEK', async () => {
    const { envelope, dataKey } = await sealedVault();
    const kek = await deriveKeyEncryptionKey(fastKdf, PASSPHRASE, envelope.header);
    const variants: readonly VaultHeader[] = [
      { ...envelope.header, vaultId: '6f0c2a4e-3b1d-4c5e-9f7a-0123456789ab' },
      { ...envelope.header, salt: new Uint8Array(16) },
      { ...envelope.header, kdf: { ...envelope.header.kdf, iterations: 4 } },
    ];
    for (const header of variants) {
      const altered = { ...envelope, header };
      assert.deepEqual(await unwrapDataKey(kek, altered), { ok: false, error: 'phrase-incorrecte' });
      assert.deepEqual(await openPayload(dataKey, altered), { ok: false, error: 'coffre-corrompu' });
    }
  });

  it('ne laisse pas une partie chiffrée prendre la place de l\'autre', async () => {
    const { envelope, dataKey } = await sealedVault();
    const kek = await deriveKeyEncryptionKey(fastKdf, PASSPHRASE, envelope.header);
    assert.deepEqual(await unwrapDataKey(kek, { ...envelope, wrappedDek: envelope.payload }), { ok: false, error: 'phrase-incorrecte' });
    assert.deepEqual(await openPayload(dataKey, { ...envelope, payload: envelope.wrappedDek }), { ok: false, error: 'coffre-corrompu' });
  });

  it('refuse le contenu à une autre DEK', async () => {
    const { envelope } = await sealedVault();
    assert.deepEqual(await openPayload(new Uint8Array(32).fill(1), envelope), { ok: false, error: 'coffre-corrompu' });
  });

  it('efface les octets de la KEK dès qu\'elle est importée, en clé non extractible', async () => {
    const derived: Uint8Array[] = [];
    const recordingKdf: KeyDerivation = {
      async derive(passphrase, salt, parameters) {
        const key = await fastKdf.derive(passphrase, salt, parameters);
        derived.push(key);
        return key;
      },
    };
    const kek = await deriveKeyEncryptionKey(recordingKdf, PASSPHRASE, newHeader(counterRandom(), CURRENT_KDF_PARAMETERS));
    assert.equal(kek.extractable, false);
    assert.deepEqual([...(derived[0] ?? [1])], new Array<number>(32).fill(0));
  });
});
