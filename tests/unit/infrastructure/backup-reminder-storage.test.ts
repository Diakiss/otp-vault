import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { StoredEnvelope } from '../../../src/core/crypto/vault-envelope.ts';
import type { StoredBackupReminder } from '../../../src/core/vault/backup-reminder.ts';
import { backupReminderRepository, fingerprintRepository, STORAGE_KEYS, vaultRepository } from '../../../src/infrastructure/chrome-storage.ts';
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
const RECORD: StoredBackupReminder = {
  format: 'otp-vault-rappel-sauvegarde',
  version: 1,
  vaultId: VAULT_ID,
  vaultDigest: 'ZW1wcmVpbnRl',
  exportedAtMs: 1_795_000_000_000,
};

describe('adaptateur du rappel de sauvegarde sur chrome.storage (ADR-0016)', () => {
  it('range la fiche sous sa propre clé, à part du coffre et de l\'empreinte', async () => {
    const local = new MemoryStorageArea();
    assert.equal(await backupReminderRepository(local).load(), undefined);
    await vaultRepository(local).save(ENVELOPE);
    await backupReminderRepository(local).save(RECORD);
    assert.equal(STORAGE_KEYS.backupReminder, 'backupReminder');
    assert.deepEqual([...local.items.keys()].sort(), [STORAGE_KEYS.backupReminder, STORAGE_KEYS.vault]);
    assert.deepEqual(await backupReminderRepository(local).load(), RECORD);
    assert.equal(await fingerprintRepository(local).load(), undefined);
  });

  it('s\'efface sans toucher au coffre', async () => {
    const local = new MemoryStorageArea();
    await vaultRepository(local).save(ENVELOPE);
    await backupReminderRepository(local).save(RECORD);
    await backupReminderRepository(local).remove();
    assert.equal(await backupReminderRepository(local).load(), undefined);
    assert.deepEqual([...local.items.keys()], [STORAGE_KEYS.vault]);
  });
});
