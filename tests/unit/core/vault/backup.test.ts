import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import type { KeyDerivation } from '../../../../src/core/crypto/kdf.ts';
import { sealPayload } from '../../../../src/core/crypto/vault-cipher.ts';
import { parseEnvelope, serializeEnvelope, type StoredEnvelope } from '../../../../src/core/crypto/vault-envelope.ts';
import { createTotpParameters, type OtpAlgorithm } from '../../../../src/core/otp/otp-parameters.ts';
import { BACKUP_FORMAT, BACKUP_VERSION, createBackup, openBackup, parseBackup, type BackupFile } from '../../../../src/core/vault/backup.ts';
import type { NewAccount } from '../../../../src/core/vault/vault-service.ts';
import { decodeBase64, encodeBase64 } from '../../../../src/shared/base64.ts';
import { ascii } from '../../support/bytes.ts';
import { expectOk } from '../../support/result.ts';
import { fastKdf, vaultFixture } from './fakes.ts';

const PASSPHRASE = 'cheval correct pile agrafe';

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };

function account(issuer: string, name: string, secret: string, algorithm: OtpAlgorithm, digits: number, periodSeconds: number): NewAccount {
  return { issuer, account: name, parameters: expectOk(createTotpParameters({ secret: ascii(secret), algorithm, digits, periodSeconds })) };
}

/** Secrets des vecteurs de la RFC 6238 : publics, jamais de vrais comptes. */
const ACCOUNTS: readonly NewAccount[] = [
  account('Exemple', 'alice@example.com', '12345678901234567890', 'SHA-1', 6, 30),
  account('Banque', 'bob', '12345678901234567890123456789012', 'SHA-256', 8, 60),
];

/** Valeur telle qu'elle sort d'un fichier : passée par JSON. */
function overTheWire<T>(value: T): Mutable<T> {
  return JSON.parse(JSON.stringify(value)) as Mutable<T>;
}

/** Sauvegarde d'un coffre neuf contenant `accounts`, telle qu'elle serait relue depuis le fichier. */
async function backupOf(accounts: readonly NewAccount[] = ACCOUNTS): Promise<Mutable<BackupFile>> {
  const { service } = vaultFixture();
  expectOk(await service.create(PASSPHRASE));
  expectOk(await service.importAccounts(accounts));
  return overTheWire(expectOk(await service.exportBackup()));
}

/** Dérivation rapide qui retient chaque phrase de passe reçue, pour vérifier son effacement et compter les appels. */
function recordingKdf(): { readonly kdf: KeyDerivation; readonly passphrases: Uint8Array[] } {
  const passphrases: Uint8Array[] = [];
  return {
    passphrases,
    kdf: {
      derive(passphrase, salt, parameters) {
        passphrases.push(passphrase);
        return fastKdf.derive(passphrase, salt, parameters);
      },
    },
  };
}

function flipBit(base64: string, bit: number): string {
  const bytes = expectOk(decodeBase64(base64));
  const index = Math.floor(bit / 8) % bytes.length;
  bytes[index] = (bytes[index] ?? 0) ^ (1 << (bit % 8));
  return encodeBase64(bytes);
}

function comparable(accounts: readonly NewAccount[]): unknown[] {
  return accounts.map(({ issuer, account: name, parameters }) => ({ issuer, name, ...parameters, secret: Array.from(parameters.secret) }));
}

describe('createBackup et parseBackup', () => {
  it('enveloppe le coffre stocké, puis le relit à l\'identique après un passage par JSON', async () => {
    const fixture = vaultFixture();
    expectOk(await fixture.service.create(PASSPHRASE));
    const stored = fixture.vaults.stored as StoredEnvelope;
    const backup = createBackup(stored);
    assert.deepEqual(backup, { format: BACKUP_FORMAT, version: BACKUP_VERSION, vault: stored });
    assert.equal(BACKUP_FORMAT, 'otp-vault-backup');
    assert.equal(BACKUP_VERSION, 1);
    assert.deepEqual(parseBackup(overTheWire(backup)), parseEnvelope(stored));
  });

  it('refuse ce qui n\'est pas une sauvegarde d\'OTP Vault', async () => {
    const { format, version, vault } = await backupOf([]);
    const refused: unknown[] = [
      undefined,
      null,
      'otp-vault-backup',
      42,
      [],
      {},
      vault,
      { format, version },
      { format, vault },
      { version, vault },
      { format, version, vault, extra: true },
      { format: 'otp-vault', version, vault },
      { format: 'OTP-VAULT-BACKUP', version, vault },
      { format: 1, version, vault },
      JSON.parse(`{"__proto__":{},${JSON.stringify({ format, version, vault }).slice(1)}`),
    ];
    for (const value of refused) {
      assert.deepEqual(parseBackup(value), { ok: false, error: 'coffre-illisible' }, JSON.stringify(value));
    }
  });

  it('distingue une version future d\'une version mal formée', async () => {
    const backup = await backupOf([]);
    for (const version of [2, 0, -1, 1.5, 1e6]) {
      assert.deepEqual(parseBackup({ ...backup, version }), { ok: false, error: 'version-non-prise-en-charge' }, String(version));
    }
    for (const version of ['1', null, true, [1], {}]) {
      assert.deepEqual(parseBackup({ ...backup, version }), { ok: false, error: 'coffre-illisible' }, JSON.stringify(version));
    }
  });

  it('relit le coffre qu\'elle contient avec les règles du coffre', async () => {
    const cases: readonly [string, (backup: Mutable<BackupFile>) => void, string][] = [
      ['coffre vide', (backup) => Object.assign(backup, { vault: {} }), 'coffre-illisible'],
      ['version du coffre', (backup) => Object.assign(backup.vault, { version: 2 }), 'version-non-prise-en-charge'],
      ['mémoire d\'Argon2id trop faible', (backup) => Object.assign(backup.vault.kdf, { memoryKiB: 1 }), 'parametres-de-derivation-refuses'],
      ['contenu qui n\'est pas du base64', (backup) => Object.assign(backup.vault.payload, { ciphertext: '***' }), 'coffre-illisible'],
    ];
    for (const [label, tamper, error] of cases) {
      const backup = await backupOf([]);
      tamper(backup);
      assert.deepEqual(parseBackup(backup), { ok: false, error }, label);
    }
  });
});

describe('openBackup', () => {
  it('rend les comptes de la sauvegarde avec sa phrase de passe', async () => {
    const envelope = expectOk(parseBackup(await backupOf()));
    const accounts = expectOk(await openBackup(envelope, PASSPHRASE, fastKdf));
    assert.deepEqual(comparable(accounts), comparable(ACCOUNTS));
  });

  it('refuse une mauvaise phrase de passe', async () => {
    const envelope = expectOk(parseBackup(await backupOf()));
    assert.deepEqual(await openBackup(envelope, 'une toute autre phrase de passe', fastKdf), { ok: false, error: 'phrase-incorrecte' });
  });

  it('refuse une phrase de passe hors des règles sans lancer la dérivation', async () => {
    const envelope = expectOk(parseBackup(await backupOf()));
    const { kdf, passphrases } = recordingKdf();
    for (const passphrase of ['', 'trop courte', 'a'.repeat(1025), `${PASSPHRASE}\uD800`]) {
      assert.deepEqual(await openBackup(envelope, passphrase, kdf), { ok: false, error: 'phrase-incorrecte' }, passphrase.slice(0, 20));
    }
    assert.equal(passphrases.length, 0);
  });

  it('refuse chaque partie chiffrée modifiée, sans jamais rendre de comptes (propriété)', async () => {
    const original = await backupOf();
    const fields: readonly [string, (backup: Mutable<BackupFile>, bit: number) => void, string][] = [
      ['sel', (backup, bit) => (backup.vault.kdf.salt = flipBit(backup.vault.kdf.salt, bit)), 'phrase-incorrecte'],
      ['IV de la DEK', (backup, bit) => (backup.vault.wrappedDek.iv = flipBit(backup.vault.wrappedDek.iv, bit)), 'phrase-incorrecte'],
      ['DEK chiffrée', (backup, bit) => (backup.vault.wrappedDek.ciphertext = flipBit(backup.vault.wrappedDek.ciphertext, bit)), 'phrase-incorrecte'],
      ['IV du contenu', (backup, bit) => (backup.vault.payload.iv = flipBit(backup.vault.payload.iv, bit)), 'coffre-corrompu'],
      ['contenu chiffré', (backup, bit) => (backup.vault.payload.ciphertext = flipBit(backup.vault.payload.ciphertext, bit)), 'coffre-corrompu'],
    ];
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...fields), fc.nat({ max: 4095 }), async ([label, tamper, error], bit) => {
        const backup = overTheWire(original);
        tamper(backup, bit);
        const envelope = expectOk(parseBackup(backup));
        assert.deepEqual(await openBackup(envelope, PASSPHRASE, fastKdf), { ok: false, error }, `${label}, bit ${bit}`);
      }),
      { numRuns: 100 },
    );
  });

  it('refuse un contenu bien chiffré, mais mal formé une fois déchiffré', async () => {
    const fixture = vaultFixture();
    expectOk(await fixture.service.create(PASSPHRASE));
    const envelope = expectOk(parseEnvelope(fixture.vaults.stored));
    const encodedKey = fixture.session.stored;
    if (typeof encodedKey !== 'string') {
      assert.fail('Aucune clé de session');
    }
    const forged = await sealPayload(expectOk(decodeBase64(encodedKey)), envelope.header, ascii('{"version":1}'), {
      bytes: (length) => new Uint8Array(length).fill(0x42),
    });
    const backup = overTheWire(createBackup(serializeEnvelope({ ...envelope, payload: forged })));
    assert.deepEqual(await openBackup(expectOk(parseBackup(backup)), PASSPHRASE, fastKdf), { ok: false, error: 'coffre-corrompu' });
  });

  it('efface la phrase de passe encodée après usage, en cas de succès comme d\'échec', async () => {
    const envelope = expectOk(parseBackup(await backupOf()));
    const { kdf, passphrases } = recordingKdf();
    expectOk(await openBackup(envelope, PASSPHRASE, kdf));
    assert.deepEqual(await openBackup(envelope, 'une toute autre phrase de passe', kdf), { ok: false, error: 'phrase-incorrecte' });
    assert.equal(passphrases.length, 2);
    for (const passphrase of passphrases) {
      assert.ok(passphrase.length > 0);
      assert.ok(passphrase.every((byte) => byte === 0));
    }
  });

  it('rend intacte toute liste de comptes sauvegardée (propriété)', async () => {
    const accounts = fc.uniqueArray(
      fc.record({
        issuer: fc.string({ maxLength: 20 }),
        account: fc.string({ maxLength: 20 }),
        secret: fc.uint8Array({ minLength: 10, maxLength: 64 }),
        algorithm: fc.constantFrom<OtpAlgorithm>('SHA-1', 'SHA-256', 'SHA-512'),
        digits: fc.constantFrom(6, 8),
        periodSeconds: fc.constantFrom(30, 60),
      }),
      { maxLength: 5, selector: ({ secret }) => encodeBase64(secret) },
    );
    await fc.assert(
      fc.asyncProperty(accounts, async (drawn) => {
        const created: NewAccount[] = drawn.map(({ issuer, account: name, secret, algorithm, digits, periodSeconds }) => ({
          issuer,
          account: name,
          parameters: expectOk(createTotpParameters({ secret, algorithm, digits, periodSeconds })),
        }));
        const envelope = expectOk(parseBackup(await backupOf(created)));
        const restored = expectOk(await openBackup(envelope, PASSPHRASE, fastKdf));
        assert.deepEqual(
          restored.map(({ parameters }) => encodeBase64(parameters.secret)),
          created.map(({ parameters }) => encodeBase64(parameters.secret)),
        );
      }),
      { numRuns: 25 },
    );
  });
});
