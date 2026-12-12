import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createTotpParameters } from '../../../../src/core/otp/otp-parameters.ts';
import type { StoredBackupReminder } from '../../../../src/core/vault/backup-reminder.ts';
import type { NewAccount } from '../../../../src/core/vault/vault-service.ts';
import { expectOk } from '../../support/result.ts';
import { vaultFixture, type VaultFixture } from './fakes.ts';
import { MemoryRecordRepository } from './record-fakes.ts';

const PASSPHRASE = 'cheval correct pile agrafe';
const NEW_PASSPHRASE = 'une toute nouvelle phrase de passe';
const NONE = { state: 'aucune' } as const;

interface Fixture extends VaultFixture {
  readonly backups: MemoryRecordRepository<StoredBackupReminder>;
}

/** Compte fictif ; les 4 premiers octets du secret portent le numéro, pour que chaque compte soit unique. */
function newAccount(index: number): NewAccount {
  const secret = Uint8Array.from({ length: 20 }, (_, position) => (position < 4 ? (index >>> (8 * (3 - position))) & 0xff : position));
  return {
    issuer: `Émetteur ${index}`,
    account: `compte${index}@example.com`,
    parameters: expectOk(createTotpParameters({ secret, algorithm: 'SHA-1', digits: 6, periodSeconds: 30 })),
  };
}

function fixtureWithBackups(): Fixture {
  const backups = new MemoryRecordRepository<StoredBackupReminder>();
  return { ...vaultFixture({ backups }), backups };
}

async function createdVault(...indexes: number[]): Promise<Fixture> {
  const fixture = fixtureWithBackups();
  expectOk(await fixture.service.create(PASSPHRASE));
  if (indexes.length > 0) {
    expectOk(await fixture.service.importAccounts(indexes.map(newAccount)));
  }
  return fixture;
}

/** Coffre exporté, à l'instant courant de l'horloge : la sauvegarde est à jour. */
async function exportedVault(...indexes: number[]): Promise<Fixture> {
  const fixture = await createdVault(...indexes);
  expectOk(await fixture.service.exportBackup());
  return fixture;
}

/** Sauvegarde telle qu'elle serait relue depuis le fichier : passée par JSON. */
async function backupFrom(fixture: VaultFixture): Promise<unknown> {
  return JSON.parse(JSON.stringify(expectOk(await fixture.service.exportBackup()))) as unknown;
}

describe('VaultService : rappel de sauvegarde (ADR-0016)', () => {
  it('refuse l\'état sans coffre', async () => {
    assert.deepEqual(await fixtureWithBackups().service.backupStatus(), { ok: false, error: 'coffre-absent' });
  });

  it('ne connaît aucune sauvegarde d\'un coffre neuf, puis la sait à jour après l\'export, coffre verrouillé compris', async () => {
    const fixture = await createdVault(1);
    assert.deepEqual(await fixture.service.backupStatus(), { ok: true, value: NONE });
    await fixture.service.lock();
    const exportedAtMs = fixture.clock.now();
    expectOk(await fixture.service.exportBackup());
    fixture.clock.advance(5_000);
    assert.deepEqual(await fixture.service.backupStatus(), { ok: true, value: { state: 'a-jour', exportedAtMs } });
  });

  it('devient périmée quand le coffre change : import, suppression, changement de phrase de passe, fusion', async () => {
    const changes: readonly [string, (fixture: Fixture) => Promise<void>][] = [
      [
        'import',
        async ({ service }) => {
          expectOk(await service.importAccounts([newAccount(2)]));
        },
      ],
      [
        'suppression',
        async ({ service }) => {
          expectOk(await service.removeAccount(expectOk(await service.codes())[0]?.id ?? ''));
        },
      ],
      [
        'phrase de passe',
        async ({ service }) => {
          expectOk(await service.changePassphrase(PASSPHRASE, NEW_PASSPHRASE));
        },
      ],
      [
        'fusion',
        async ({ service }) => {
          const other = await createdVault(3);
          expectOk(await service.importBackup(await backupFrom(other), PASSPHRASE));
        },
      ],
    ];
    for (const [label, change] of changes) {
      const fixture = await exportedVault(1);
      const exportedAtMs = fixture.clock.now();
      fixture.clock.advance(1_000);
      await change(fixture);
      assert.deepEqual(await fixture.service.backupStatus(), { ok: true, value: { state: 'perimee', exportedAtMs } }, label);
      expectOk(await fixture.service.exportBackup());
      assert.deepEqual(await fixture.service.backupStatus(), { ok: true, value: { state: 'a-jour', exportedAtMs: exportedAtMs + 1_000 } }, label);
    }
  });

  it('reste à jour quand rien ne change : verrouillage, déverrouillage, lecture des codes, fusion sans nouveau compte', async () => {
    const fixture = await exportedVault(1);
    const exportedAtMs = fixture.clock.now();
    await fixture.service.lock();
    expectOk(await fixture.service.unlock(PASSPHRASE));
    expectOk(await fixture.service.codes());
    expectOk(await fixture.service.importBackup(await backupFrom(await createdVault(1)), PASSPHRASE));
    assert.deepEqual(await fixture.service.backupStatus(), { ok: true, value: { state: 'a-jour', exportedAtMs } });
  });

  it('tient pour à jour un coffre restauré : le fichier restauré contient les mêmes comptes, sous la même phrase', async () => {
    const backup = await backupFrom(await createdVault(1, 2));
    const fresh = fixtureWithBackups();
    fresh.clock.advance(3_000);
    expectOk(await fresh.service.importBackup(backup, PASSPHRASE));
    assert.deepEqual(await fresh.service.backupStatus(), { ok: true, value: { state: 'a-jour', exportedAtMs: fresh.clock.now() } });
  });

  it('ne note rien quand l\'export ou la restauration échouent', async () => {
    const unreadable = await createdVault(1);
    unreadable.vaults.stored = { format: 'otp-vault' };
    assert.deepEqual(await unreadable.service.exportBackup(), { ok: false, error: 'coffre-illisible' });
    assert.deepEqual(await unreadable.service.backupStatus(), { ok: false, error: 'coffre-illisible' });
    assert.equal(unreadable.backups.saves, 0);

    const fresh = fixtureWithBackups();
    const backup = await backupFrom(await createdVault(1));
    assert.deepEqual(await fresh.service.importBackup(backup, NEW_PASSPHRASE), { ok: false, error: 'phrase-incorrecte' });
    assert.equal(fresh.backups.saves, 0);

    // Un coffre apparu entre la lecture du fichier et l'écriture fait échouer la création : rien n'est noté.
    const raced = fixtureWithBackups();
    const existing = { format: 'otp-vault' };
    let loads = 0;
    raced.vaults.load = () => Promise.resolve((loads += 1) === 1 ? undefined : existing);
    assert.deepEqual(await raced.service.importBackup(backup, PASSPHRASE), { ok: false, error: 'coffre-existant' });
    assert.equal(raced.backups.saves, 0);
  });

  it('efface la fiche avec le coffre ; un nouveau coffre n\'a aucune sauvegarde', async () => {
    const fixture = await exportedVault(1);
    await fixture.service.erase();
    assert.equal(fixture.backups.stored, undefined);
    expectOk(await fixture.service.create(PASSPHRASE));
    assert.deepEqual(await fixture.service.backupStatus(), { ok: true, value: NONE });
  });

  it('sans dépôt pour la fiche, exporte quand même et ne connaît aucune sauvegarde', async () => {
    const fixture = vaultFixture();
    expectOk(await fixture.service.create(PASSPHRASE));
    expectOk(await fixture.service.exportBackup());
    assert.deepEqual(await fixture.service.backupStatus(), { ok: true, value: NONE });
    await fixture.service.erase();
    expectOk(await fixture.service.importBackup(await backupFrom(await createdVault(1)), PASSPHRASE));
  });
});
