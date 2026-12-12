import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { StoredEnvelope } from '../../../src/core/crypto/vault-envelope.ts';
import type { StoredFingerprint } from '../../../src/core/vault/fingerprint-unlock.ts';
import { fingerprintRepository, STORAGE_KEYS, vaultRepository } from '../../../src/infrastructure/chrome-storage.ts';
import { MemoryStorageArea } from './memory-storage-area.ts';

/** Valeurs fictives : seules leurs clés de stockage comptent ici. */
const VAULT_ID = '6f0c2a4e-3b1d-4c5e-9f7a-0123456789ab';
const ENVELOPE: StoredEnvelope = {
  format: 'otp-vault',
  version: 1,
  vaultId: VAULT_ID,
  kdf: { algorithm: 'argon2id', memoryKiB: 262_144, iterations: 3, parallelism: 4, salt: 'c2Vs' },
  wrappedDek: { iv: 'aXY=', ciphertext: 'Y2xl' },
  payload: { iv: 'aXY=', ciphertext: 'Y29udGVudQ==' },
};
const RECORD: StoredFingerprint = {
  format: 'otp-vault-empreinte',
  version: 1,
  vaultId: VAULT_ID,
  credentialId: 'Y2xlZg==',
  prfSalt: 'c2Vs',
  wrappedDek: { iv: 'aXY=', ciphertext: 'Y2xl' },
  passphraseCheckedAtMs: 1_795_000_000_000,
};

describe('adaptateur de l\'empreinte sur chrome.storage (ADR-0015)', () => {
  it('range la copie de la DEK sous sa propre clé, à part du coffre', async () => {
    const local = new MemoryStorageArea();
    assert.equal(await fingerprintRepository(local).load(), undefined);
    await vaultRepository(local).save(ENVELOPE);
    await fingerprintRepository(local).save(RECORD);
    assert.equal(STORAGE_KEYS.fingerprint, 'fingerprintUnlock');
    assert.deepEqual([...local.items.keys()].sort(), [STORAGE_KEYS.fingerprint, STORAGE_KEYS.vault]);
    assert.deepEqual(await fingerprintRepository(local).load(), RECORD);
    assert.deepEqual(await vaultRepository(local).load(), ENVELOPE);
  });

  it('s\'efface sans toucher au coffre', async () => {
    const local = new MemoryStorageArea();
    await vaultRepository(local).save(ENVELOPE);
    await fingerprintRepository(local).save(RECORD);
    await fingerprintRepository(local).remove();
    assert.equal(await fingerprintRepository(local).load(), undefined);
    assert.deepEqual([...local.items.keys()], [STORAGE_KEYS.vault]);
  });
});
