import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import { parseEnvelope, serializeEnvelope, type StoredEnvelope } from '../../../../src/core/crypto/vault-envelope.ts';
import {
  BACKUP_REMINDER_FORMAT,
  BACKUP_REMINDER_VERSION,
  BackupReminder,
  vaultDigest,
  type StoredBackupReminder,
} from '../../../../src/core/vault/backup-reminder.ts';
import { expectOk } from '../../support/result.ts';
import { FakeClock, vaultFixture, type VaultFixture } from './fakes.ts';
import { MemoryRecordRepository } from './record-fakes.ts';

const PASSPHRASE = 'cheval correct pile agrafe';
const NEW_PASSPHRASE = 'une toute nouvelle phrase de passe';
const NONE = { state: 'aucune' } as const;

interface Fixture {
  readonly repository: MemoryRecordRepository<StoredBackupReminder>;
  readonly clock: FakeClock;
  readonly reminder: BackupReminder;
}

function fixture(): Fixture {
  const repository = new MemoryRecordRepository<StoredBackupReminder>();
  const clock = new FakeClock();
  return { repository, clock, reminder: new BackupReminder({ repository, clock }) };
}

/** Coffre tel que le service le lit : relu strictement, puis resérialisé. */
function storedEnvelope(vault: VaultFixture): StoredEnvelope {
  return serializeEnvelope(expectOk(parseEnvelope(vault.vaults.stored)));
}

async function createdVault(): Promise<VaultFixture> {
  const vault = vaultFixture();
  expectOk(await vault.service.create(PASSPHRASE));
  return vault;
}

describe('BackupReminder : état de la sauvegarde (ADR-0016)', () => {
  it('ne connaît aucune sauvegarde tant qu\'aucun export n\'est noté', async () => {
    const vault = await createdVault();
    assert.deepEqual(await fixture().reminder.status(storedEnvelope(vault)), NONE);
  });

  it('note l\'export : identifiant du coffre, empreinte de sa forme chiffrée et date, rien d\'autre', async () => {
    const vault = await createdVault();
    const current = fixture();
    const envelope = storedEnvelope(vault);
    await current.reminder.recordExport(envelope);
    assert.deepEqual(current.repository.stored, {
      format: BACKUP_REMINDER_FORMAT,
      version: BACKUP_REMINDER_VERSION,
      vaultId: envelope.vaultId,
      vaultDigest: await vaultDigest(envelope),
      exportedAtMs: current.clock.now(),
    });
    current.clock.advance(60_000);
    assert.deepEqual(await current.reminder.status(storedEnvelope(vault)), { state: 'a-jour', exportedAtMs: current.clock.now() - 60_000 });
  });

  it('devient périmée dès que le coffre est réécrit, en gardant la date du dernier export', async () => {
    const vault = await createdVault();
    const current = fixture();
    await current.reminder.recordExport(storedEnvelope(vault));
    const exportedAtMs = current.clock.now();
    expectOk(await vault.service.changePassphrase(PASSPHRASE, NEW_PASSPHRASE));
    current.clock.advance(1_000);
    assert.deepEqual(await current.reminder.status(storedEnvelope(vault)), { state: 'perimee', exportedAtMs });
    await current.reminder.recordExport(storedEnvelope(vault));
    assert.deepEqual(await current.reminder.status(storedEnvelope(vault)), { state: 'a-jour', exportedAtMs: exportedAtMs + 1_000 });
  });

  it('ignore la fiche d\'un autre coffre', async () => {
    const vault = await createdVault();
    const current = fixture();
    const first = storedEnvelope(vault);
    await current.reminder.recordExport(first);
    // L'aléa des tests est déterministe : c'est le même fixture, effacé puis recréé, qui donne un autre coffre.
    await vault.service.erase();
    expectOk(await vault.service.create(PASSPHRASE));
    const second = storedEnvelope(vault);
    assert.notEqual(second.vaultId, first.vaultId);
    assert.deepEqual(await current.reminder.status(second), NONE);
  });

  it('oublie la sauvegarde une fois la fiche retirée', async () => {
    const vault = await createdVault();
    const current = fixture();
    await current.reminder.recordExport(storedEnvelope(vault));
    await current.reminder.remove();
    assert.equal(current.repository.stored, undefined);
    assert.deepEqual(await current.reminder.status(storedEnvelope(vault)), NONE);
  });

  it('traite comme absente une fiche illisible', async () => {
    const vault = await createdVault();
    const envelope = storedEnvelope(vault);
    // Valeurs que le type stocké interdit : la fiche est vue comme un objet JSON quelconque.
    const changes: readonly [string, (record: Record<string, unknown>) => void][] = [
      ['clé en trop', (record) => (record['extra'] = 1)],
      ['clé manquante', (record) => delete record['exportedAtMs']],
      ['autre format', (record) => (record['format'] = 'otp-vault')],
      ['autre version', (record) => (record['version'] = 2)],
      ['identifiant illisible', (record) => (record['vaultId'] = 7)],
      ['empreinte illisible', (record) => (record['vaultDigest'] = 7)],
      ['empreinte trop courte', (record) => (record['vaultDigest'] = Buffer.alloc(31).toString('base64'))],
      ['empreinte pas en base64', (record) => (record['vaultDigest'] = '!'.repeat(44))],
      ['date illisible', (record) => (record['exportedAtMs'] = '2026-12-12')],
      ['date négative', (record) => (record['exportedAtMs'] = -1)],
      ['date fractionnaire', (record) => (record['exportedAtMs'] = 1.5)],
      ['date non numérique', (record) => (record['exportedAtMs'] = Number.NaN)],
      ['date infinie', (record) => (record['exportedAtMs'] = Number.POSITIVE_INFINITY)],
    ];
    for (const [label, change] of changes) {
      const current = fixture();
      await current.reminder.recordExport(envelope);
      change(current.repository.stored as Record<string, unknown>);
      assert.deepEqual(await current.reminder.status(envelope), NONE, label);
    }
    const unreadable = fixture();
    unreadable.repository.stored = 'pas une fiche';
    assert.deepEqual(await unreadable.reminder.status(envelope), NONE);
  });

  it('accepte une date nulle, la plus ancienne possible', async () => {
    const vault = await createdVault();
    const current = fixture();
    current.clock.nowMs = 0;
    await current.reminder.recordExport(storedEnvelope(vault));
    assert.deepEqual(await current.reminder.status(storedEnvelope(vault)), { state: 'a-jour', exportedAtMs: 0 });
  });
});

describe('vaultDigest (ADR-0016)', () => {
  it('est le SHA-256 de la forme JSON du coffre, en base64, et ne change pas tant que le coffre ne change pas', async () => {
    const vault = await createdVault();
    const envelope = storedEnvelope(vault);
    const expected = createHash('sha256').update(JSON.stringify(envelope)).digest('base64');
    assert.equal(await vaultDigest(envelope), expected);
    assert.equal(await vaultDigest(storedEnvelope(vault)), expected);
  });

  it('change à chaque réécriture du coffre, même sans nouveau compte', async () => {
    const vault = await createdVault();
    const before = await vaultDigest(storedEnvelope(vault));
    await vault.service.lock();
    expectOk(await vault.service.changePassphrase(PASSPHRASE, PASSPHRASE));
    assert.notEqual(await vaultDigest(storedEnvelope(vault)), before);
  });
});
