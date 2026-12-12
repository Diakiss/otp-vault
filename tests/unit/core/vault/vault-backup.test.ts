import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CURRENT_KDF_PARAMETERS, KDF_LIMITS, type KdfParameters, type KeyDerivation } from '../../../../src/core/crypto/kdf.ts';
import type { StoredEnvelope } from '../../../../src/core/crypto/vault-envelope.ts';
import { createTotpParameters } from '../../../../src/core/otp/otp-parameters.ts';
import type { BackupFile } from '../../../../src/core/vault/backup.ts';
import { MAX_ACCOUNTS } from '../../../../src/core/vault/vault-payload.ts';
import type { NewAccount } from '../../../../src/core/vault/vault-service.ts';
import { encodeBase64 } from '../../../../src/shared/base64.ts';
import { expectOk } from '../../support/result.ts';
import { fastKdf, vaultFixture, type VaultFixture } from './fakes.ts';

const PASSPHRASE = 'cheval correct pile agrafe';
const OTHER_PASSPHRASE = 'une toute autre phrase de passe';
const FLOOR_PARAMETERS: KdfParameters = { memoryKiB: KDF_LIMITS.memoryKiB.min, iterations: KDF_LIMITS.iterations.min, parallelism: 1 };

/** Compte fictif ; les 4 premiers octets du secret portent le numéro, pour que chaque compte soit unique. */
function newAccount(index: number): NewAccount {
  const secret = Uint8Array.from({ length: 20 }, (_, position) => (position < 4 ? (index >>> (8 * (3 - position))) & 0xff : position));
  return {
    issuer: `Émetteur ${index}`,
    account: `compte${index}@example.com`,
    parameters: expectOk(createTotpParameters({ secret, algorithm: 'SHA-1', digits: 6, periodSeconds: 30 })),
  };
}

function accounts(...indexes: number[]): NewAccount[] {
  return indexes.map(newAccount);
}

/** Dérivation rapide qui compte ses appels : Argon2id coûte 256 Mio et environ une seconde. */
function countingKdf(): { readonly kdf: KeyDerivation; readonly calls: () => number } {
  let calls = 0;
  return {
    calls: () => calls,
    kdf: {
      derive(passphrase, salt, parameters) {
        calls += 1;
        return fastKdf.derive(passphrase, salt, parameters);
      },
    },
  };
}

async function vaultWith(passphrase: string, content: readonly NewAccount[], overrides: Parameters<typeof vaultFixture>[0] = {}): Promise<VaultFixture> {
  const fixture = vaultFixture(overrides);
  expectOk(await fixture.service.create(passphrase));
  if (content.length > 0) {
    expectOk(await fixture.service.importAccounts(content));
  }
  return fixture;
}

/** Sauvegarde telle qu'elle serait relue depuis le fichier : passée par JSON. */
async function backupFrom(fixture: VaultFixture): Promise<unknown> {
  return JSON.parse(JSON.stringify(expectOk(await fixture.service.exportBackup()))) as unknown;
}

function storedEnvelope(fixture: VaultFixture): StoredEnvelope {
  return fixture.vaults.stored as StoredEnvelope;
}

/** Libellés des comptes du coffre, triés. */
async function labels(fixture: VaultFixture): Promise<string[]> {
  return expectOk(await fixture.service.codes())
    .map(({ issuer, account }) => `${issuer} / ${account}`)
    .sort();
}

describe('VaultService : export d\'une sauvegarde (ADR-0014)', () => {
  it('exporte le coffre tel qu\'il est stocké, verrouillé ou non, sans rien écrire', async () => {
    const fixture = await vaultWith(PASSPHRASE, accounts(1, 2));
    const saves = fixture.vaults.saves;
    const expected: BackupFile = { format: 'otp-vault-backup', version: 1, vault: storedEnvelope(fixture) };
    assert.deepEqual(await fixture.service.exportBackup(), { ok: true, value: expected });
    await fixture.service.lock();
    assert.deepEqual(await fixture.service.exportBackup(), { ok: true, value: expected });
    assert.equal(fixture.vaults.saves, saves);
  });

  it('refuse sans coffre, ou si le coffre stocké est illisible', async () => {
    const fixture = vaultFixture();
    assert.deepEqual(await fixture.service.exportBackup(), { ok: false, error: 'coffre-absent' });
    fixture.vaults.stored = { format: 'otp-vault' };
    assert.deepEqual(await fixture.service.exportBackup(), { ok: false, error: 'coffre-illisible' });
  });

  it('exporte un coffre qui s\'ouvre avec la phrase de passe actuelle, plus avec l\'ancienne', async () => {
    const source = await vaultWith(PASSPHRASE, accounts(1));
    expectOk(await source.service.changePassphrase(PASSPHRASE, OTHER_PASSPHRASE));
    const backup = await backupFrom(source);
    const target = vaultFixture();
    assert.deepEqual(await target.service.importBackup(backup, PASSPHRASE), { ok: false, error: 'phrase-incorrecte' });
    assert.deepEqual(await target.service.importBackup(backup, OTHER_PASSPHRASE), { ok: true, value: { added: 1, duplicates: 0 } });
  });
});

describe('VaultService : restauration sur un navigateur neuf (ADR-0014)', () => {
  it('recrée le coffre déverrouillé, avec la phrase de passe de la sauvegarde, en une seule écriture', async () => {
    const source = await vaultWith(PASSPHRASE, accounts(1, 2));
    const target = vaultFixture();
    assert.deepEqual(await target.service.importBackup(await backupFrom(source), PASSPHRASE), { ok: true, value: { added: 2, duplicates: 0 } });
    assert.equal(target.vaults.saves, 1);
    assert.deepEqual(await target.service.status(), { state: 'deverrouille' });
    assert.deepEqual(
      expectOk(await target.service.codes()).map(({ issuer, account, code }) => ({ issuer, account, code })),
      expectOk(await source.service.codes()).map(({ issuer, account, code }) => ({ issuer, account, code })),
    );
    await target.service.lock();
    assert.deepEqual(await target.service.unlock(OTHER_PASSPHRASE), { ok: false, error: 'phrase-incorrecte' });
    expectOk(await target.service.unlock(PASSPHRASE));
  });

  it('rechiffre le coffre restauré : identifiant, sel et DEK neufs, paramètres d\'Argon2id courants', async () => {
    const source = await vaultWith(PASSPHRASE, accounts(1), { kdfParameters: FLOOR_PARAMETERS });
    const target = vaultFixture();
    expectOk(await target.service.importBackup(await backupFrom(source), PASSPHRASE));
    const before = storedEnvelope(source);
    const after = storedEnvelope(target);
    assert.notEqual(after.vaultId, before.vaultId);
    assert.notEqual(after.kdf.salt, before.kdf.salt);
    assert.equal(before.kdf.memoryKiB, FLOOR_PARAMETERS.memoryKiB);
    assert.deepEqual(
      { memoryKiB: after.kdf.memoryKiB, iterations: after.kdf.iterations, parallelism: after.kdf.parallelism },
      CURRENT_KDF_PARAMETERS,
    );
    assert.equal(typeof target.session.stored, 'string');
    assert.notEqual(target.session.stored, source.session.stored);
  });

  it('restaure la sauvegarde d\'un coffre vide', async () => {
    const source = await vaultWith(PASSPHRASE, []);
    const target = vaultFixture();
    assert.deepEqual(await target.service.importBackup(await backupFrom(source), PASSPHRASE), { ok: true, value: { added: 0, duplicates: 0 } });
    assert.deepEqual(await target.service.codes(), { ok: true, value: [] });
  });

  it('passe en file : une création lancée pendant la restauration trouve le coffre restauré', async () => {
    const backup = await backupFrom(await vaultWith(PASSPHRASE, accounts(1)));
    const target = vaultFixture();
    const [restored, created] = await Promise.all([target.service.importBackup(backup, PASSPHRASE), target.service.create(OTHER_PASSPHRASE)]);
    assert.deepEqual(restored, { ok: true, value: { added: 1, duplicates: 0 } });
    assert.deepEqual(created, { ok: false, error: 'coffre-existant' });
    assert.deepEqual(await labels(target), ['Émetteur 1 / compte1@example.com']);
  });
});

describe('VaultService : fusion d\'une sauvegarde dans le coffre ouvert (ADR-0014)', () => {
  it('ajoute les comptes nouveaux, compte les doublons, et garde la phrase de passe du coffre', async () => {
    const backup = await backupFrom(await vaultWith(PASSPHRASE, accounts(1, 2)));
    const target = await vaultWith(OTHER_PASSPHRASE, accounts(2, 3));
    assert.deepEqual(await target.service.importBackup(backup, PASSPHRASE), { ok: true, value: { added: 1, duplicates: 1 } });
    assert.deepEqual(await labels(target), [1, 2, 3].map((index) => `Émetteur ${index} / compte${index}@example.com`));
    await target.service.lock();
    assert.deepEqual(await target.service.unlock(PASSPHRASE), { ok: false, error: 'phrase-incorrecte' });
    expectOk(await target.service.unlock(OTHER_PASSPHRASE));
  });

  it('ne réécrit rien quand tous les comptes sont déjà dans le coffre', async () => {
    const fixture = await vaultWith(PASSPHRASE, accounts(1, 2));
    const backup = await backupFrom(fixture);
    const saves = fixture.vaults.saves;
    assert.deepEqual(await fixture.service.importBackup(backup, PASSPHRASE), { ok: true, value: { added: 0, duplicates: 2 } });
    assert.equal(fixture.vaults.saves, saves);
  });

  it('refuse un coffre verrouillé avant toute dérivation, sans rien écrire', async () => {
    const backup = await backupFrom(await vaultWith(PASSPHRASE, accounts(1)));
    const { kdf, calls } = countingKdf();
    const target = await vaultWith(OTHER_PASSPHRASE, accounts(2), { kdf });
    await target.service.lock();
    const before = { calls: calls(), saves: target.vaults.saves };
    assert.deepEqual(await target.service.importBackup(backup, PASSPHRASE), { ok: false, error: 'coffre-verrouille' });
    assert.deepEqual({ calls: calls(), saves: target.vaults.saves }, before);
  });

  it('refuse de dépasser le nombre maximal de comptes, sans rien écrire', async () => {
    const backup = await backupFrom(await vaultWith(PASSPHRASE, accounts(MAX_ACCOUNTS, MAX_ACCOUNTS + 1)));
    const target = await vaultWith(OTHER_PASSPHRASE, Array.from({ length: MAX_ACCOUNTS - 1 }, (_, index) => newAccount(index)));
    const saves = target.vaults.saves;
    assert.deepEqual(await target.service.importBackup(backup, PASSPHRASE), { ok: false, error: 'trop-de-comptes' });
    assert.equal(target.vaults.saves, saves);
    assert.equal(expectOk(await target.service.codes()).length, MAX_ACCOUNTS - 1);
  });
});

describe('VaultService : sauvegarde refusée (ADR-0014)', () => {
  it('refuse une mauvaise phrase de passe sans rien écrire ni limiter les tentatives', async () => {
    const backup = await backupFrom(await vaultWith(PASSPHRASE, accounts(1)));
    const fresh = vaultFixture();
    const opened = await vaultWith(OTHER_PASSPHRASE, accounts(2));
    const saves = opened.vaults.saves;
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      for (const target of [fresh, opened]) {
        assert.deepEqual(await target.service.importBackup(backup, OTHER_PASSPHRASE.toUpperCase()), { ok: false, error: 'phrase-incorrecte' }, `essai ${attempt}`);
      }
    }
    assert.deepEqual([fresh.vaults.stored, fresh.session.stored, fresh.throttle.stored], [undefined, undefined, undefined]);
    assert.equal(opened.vaults.saves, saves);
    assert.equal(opened.throttle.stored, undefined);
    assert.deepEqual(await fresh.service.importBackup(backup, PASSPHRASE), { ok: true, value: { added: 1, duplicates: 0 } });
  });

  it('refuse un fichier qui n\'est pas une sauvegarde avant toute dérivation', async () => {
    const { kdf, calls } = countingKdf();
    const target = vaultFixture({ kdf });
    const backup = expectOk(await (await vaultWith(PASSPHRASE, accounts(1))).service.exportBackup());
    const cases: readonly [unknown, string][] = [
      [null, 'coffre-illisible'],
      [{ ...backup, format: 'otp-vault' }, 'coffre-illisible'],
      [{ ...backup, version: 2 }, 'version-non-prise-en-charge'],
      [{ ...backup, vault: { ...backup.vault, kdf: { ...backup.vault.kdf, memoryKiB: 1 } } }, 'parametres-de-derivation-refuses'],
    ];
    for (const [value, error] of cases) {
      assert.deepEqual(await target.service.importBackup(value, PASSPHRASE), { ok: false, error }, JSON.stringify(value).slice(0, 60));
    }
    assert.equal(calls(), 0);
    assert.equal(target.vaults.stored, undefined);
  });

  it('refuse un contenu chiffré modifié sans rien écrire', async () => {
    const backup = expectOk(await (await vaultWith(PASSPHRASE, accounts(1))).service.exportBackup());
    const ciphertext = Buffer.from(backup.vault.payload.ciphertext, 'base64');
    ciphertext[0] = (ciphertext[0] ?? 0) ^ 1;
    const tampered = { ...backup, vault: { ...backup.vault, payload: { ...backup.vault.payload, ciphertext: encodeBase64(Uint8Array.from(ciphertext)) } } };
    const target = vaultFixture();
    assert.deepEqual(await target.service.importBackup(JSON.parse(JSON.stringify(tampered)), PASSPHRASE), { ok: false, error: 'coffre-corrompu' });
    assert.deepEqual([target.vaults.stored, target.session.stored], [undefined, undefined]);
  });
});
