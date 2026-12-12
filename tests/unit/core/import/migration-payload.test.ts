import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import type { RawAccount } from '../../../../src/core/import/import-entry.ts';
import {
  decodeMigrationPayload,
  MAX_ACCOUNTS_PER_PAYLOAD,
  MAX_BATCH_SIZE,
} from '../../../../src/core/import/migration-payload.ts';
import { encodeMigrationPayload, encodeOtpParameters, type FixtureAccount } from '../../../fixtures/migration-encoder.ts';
import { bytesField, fixedField, varintField, WIRE } from '../../../fixtures/protobuf-writer.ts';
import { expectOk } from '../../support/result.ts';
import { batchIdArbitrary, fixtureAccountArbitrary } from './arbitraries.ts';

const ACCOUNT: FixtureAccount = {
  secret: Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
  name: 'ExampleMail:alice@example.com',
  issuer: 'ExampleMail',
  algorithm: 'SHA1',
  digits: 6,
  type: 'TOTP',
  counter: 0,
};
/** Version 1 et lot d'un seul QR ; le rang 0 et l'identifiant 0 sont omis, comme en protobuf 3. */
const SINGLE_BATCH = [...varintField(2, 1n), ...varintField(3, 1n)];
const ALGORITHM_NAMES = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512', MD5: 'MD5' } as const;

function payload(...parts: readonly (readonly number[])[]): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(parts.flat());
}

/** Export d'un seul compte, dont les champs sont écrits tels quels, codes d'énumération compris. */
function singleAccount(accountFields: readonly number[]): Uint8Array<ArrayBuffer> {
  return payload(bytesField(1, accountFields), SINGLE_BATCH);
}

function onlyAccount(bytes: Uint8Array<ArrayBuffer>): RawAccount {
  const [account, ...others] = expectOk(decodeMigrationPayload(bytes)).accounts;
  assert.equal(others.length, 0);
  assert.ok(account);
  return account;
}

function batchOf(accounts: readonly FixtureAccount[], size: number, index: number, version?: number): Uint8Array<ArrayBuffer> {
  return encodeMigrationPayload(version === undefined ? { accounts, size, index, id: 1 } : { accounts, size, index, id: 1, version });
}

describe('decodeMigrationPayload', () => {
  it('lit les comptes et le lot', () => {
    const decoded = expectOk(decodeMigrationPayload(encodeMigrationPayload({ accounts: [ACCOUNT], size: 3, index: 2, id: 42 })));
    assert.deepEqual(decoded.batch, { size: 3, index: 2, id: 42 });
    assert.deepEqual(decoded.accounts, [
      { kind: 'totp', secret: ACCOUNT.secret, name: ACCOUNT.name, issuer: ACCOUNT.issuer, algorithm: 'SHA-1', digits: 6, periodSeconds: 30 },
    ]);
  });

  it('lit un identifiant de lot négatif, codé sur 10 octets', () => {
    const decoded = expectOk(decodeMigrationPayload(encodeMigrationPayload({ accounts: [ACCOUNT], size: 1, index: 0, id: -1320898453 })));
    assert.equal(decoded.batch.id, -1320898453);
  });

  it('garde les 32 bits de poids faible d\'un entier trop grand, comme protobuf', () => {
    const decoded = expectOk(decodeMigrationPayload(payload(bytesField(1, encodeOtpParameters(ACCOUNT)), SINGLE_BATCH, varintField(5, 2n ** 32n + 5n))));
    assert.equal(decoded.batch.id, 5);
  });

  it('traduit les énumérations de Google, valeur « non précisée » (0) comprise', () => {
    const secret = bytesField(1, [1, 2, 3]);
    const algorithms = [[0n, 'SHA-1'], [1n, 'SHA-1'], [2n, 'SHA-256'], [3n, 'SHA-512'], [4n, 'MD5'], [5n, 'inconnu'], [-1n, 'inconnu']] as const;
    for (const [code, name] of algorithms) {
      assert.equal(onlyAccount(singleAccount([...secret, ...varintField(4, code)])).algorithm, name, `algorithme ${code.toString()}`);
    }
    const digits = [[0n, 6], [1n, 6], [2n, 8], [3n, 0]] as const;
    for (const [code, count] of digits) {
      assert.equal(onlyAccount(singleAccount([...secret, ...varintField(5, code)])).digits, count, `chiffres ${code.toString()}`);
    }
    const kinds = [[0n, 'totp'], [1n, 'hotp'], [2n, 'totp'], [3n, 'inconnu']] as const;
    for (const [code, kind] of kinds) {
      assert.equal(onlyAccount(singleAccount([...secret, ...varintField(6, code)])).kind, kind, `type ${code.toString()}`);
    }
  });

  it('applique les valeurs par défaut aux champs absents, période de 30 s comprise', () => {
    assert.deepEqual(onlyAccount(singleAccount(bytesField(1, [1, 2, 3]))), {
      kind: 'totp',
      secret: Uint8Array.from([1, 2, 3]),
      name: '',
      issuer: '',
      algorithm: 'SHA-1',
      digits: 6,
      periodSeconds: 30,
    });
  });

  it('ignore les champs inconnus, de toute nature', () => {
    const unknownAccountFields = [...varintField(99, 7n), ...fixedField(98, WIRE.fixed32, [1, 2, 3, 4]), ...bytesField(97, [9])];
    const unknownPayloadFields = [...varintField(6, 1n), ...fixedField(7, WIRE.fixed64, new Array<number>(8).fill(0)), ...bytesField(8, [1])];
    const bytes = payload(bytesField(1, [...encodeOtpParameters(ACCOUNT), ...unknownAccountFields]), SINGLE_BATCH, unknownPayloadFields);
    assert.equal(onlyAccount(bytes).name, ACCOUNT.name);
  });

  it('retient la dernière occurrence d\'un champ simple, comme protobuf', () => {
    // Version 7, puis version 1 dans SINGLE_BATCH : la seconde l'emporte.
    assert.ok(decodeMigrationPayload(payload(bytesField(1, encodeOtpParameters(ACCOUNT)), varintField(2, 7n), SINGLE_BATCH)).ok);
  });

  it('refuse un champ connu de mauvaise nature', () => {
    const cases = [
      payload(varintField(1, 5n), SINGLE_BATCH),
      payload(bytesField(1, encodeOtpParameters(ACCOUNT)), bytesField(2, [1])),
      singleAccount(varintField(1, 5n)),
      singleAccount(varintField(2, 5n)),
      singleAccount(bytesField(4, [1])),
      singleAccount(fixedField(7, WIRE.fixed64, new Array<number>(8).fill(0))),
    ];
    for (const bytes of cases) {
      assert.deepEqual(decodeMigrationPayload(bytes), { ok: false, error: 'champ-mal-type' });
    }
  });

  it('refuse un nom ou un émetteur qui n\'est pas de l\'UTF-8 valide', () => {
    for (const invalid of [[0xff], [0xc3], [0xed, 0xa0, 0x80], [0xc0, 0x80]]) {
      assert.deepEqual(decodeMigrationPayload(singleAccount(bytesField(2, invalid))), { ok: false, error: 'texte-illisible' });
      assert.deepEqual(decodeMigrationPayload(singleAccount(bytesField(3, invalid))), { ok: false, error: 'texte-illisible' });
    }
  });

  it('refuse une version absente ou négative', () => {
    for (const version of [0, -1]) {
      assert.deepEqual(decodeMigrationPayload(batchOf([ACCOUNT], 1, 0, version)), { ok: false, error: 'version-non-prise-en-charge' }, String(version));
    }
  });

  it('lit la version 2, celle des versions récentes de Google Authenticator, comme la version 1', () => {
    const version1 = expectOk(decodeMigrationPayload(batchOf([ACCOUNT], 2, 1, 1)));
    assert.deepEqual(expectOk(decodeMigrationPayload(batchOf([ACCOUNT], 2, 1, 2))), version1);
  });

  it('refuse une version inconnue, même plus récente', () => {
    for (const version of [3, 4, 100, 2 ** 31 - 1]) {
      assert.deepEqual(decodeMigrationPayload(batchOf([ACCOUNT], 1, 0, version)), { ok: false, error: 'version-non-prise-en-charge' }, String(version));
    }
  });

  it('refuse un lot incohérent, et accepte le plus grand lot permis', () => {
    const lots = [[0, 0], [MAX_BATCH_SIZE + 1, 0], [3, 3], [3, -1]] as const;
    for (const [size, index] of lots) {
      assert.deepEqual(decodeMigrationPayload(batchOf([ACCOUNT], size, index)), { ok: false, error: 'lot-invalide' }, `${size}/${index}`);
    }
    assert.ok(decodeMigrationPayload(batchOf([ACCOUNT], MAX_BATCH_SIZE, MAX_BATCH_SIZE - 1)).ok);
  });

  it('refuse un QR sans compte, ou avec plus de 100 comptes', () => {
    assert.deepEqual(decodeMigrationPayload(batchOf([], 1, 0)), { ok: false, error: 'aucun-compte' });
    const tiny: FixtureAccount = { ...ACCOUNT, name: '', issuer: '', secret: Uint8Array.from([1]) };
    const accounts = new Array<FixtureAccount>(MAX_ACCOUNTS_PER_PAYLOAD + 1).fill(tiny);
    assert.deepEqual(decodeMigrationPayload(batchOf(accounts, 1, 0)), { ok: false, error: 'trop-de-comptes' });
    assert.equal(expectOk(decodeMigrationPayload(batchOf(accounts.slice(1), 1, 0))).accounts.length, MAX_ACCOUNTS_PER_PAYLOAD);
  });

  it('transmet les erreurs de structure du message et des comptes imbriqués', () => {
    assert.deepEqual(decodeMigrationPayload(Uint8Array.from([0x80])), { ok: false, error: 'message-tronque' });
    assert.deepEqual(decodeMigrationPayload(payload(bytesField(1, [0x0a, 0x05, 1]), SINGLE_BATCH)), { ok: false, error: 'message-tronque' });
  });

  it('redonne les comptes et le lot encodés (aller-retour)', () => {
    fc.assert(
      fc.property(fc.array(fixtureAccountArbitrary, { minLength: 1, maxLength: 6 }), batchIdArbitrary, (accounts, id) => {
        const decoded = expectOk(decodeMigrationPayload(encodeMigrationPayload({ accounts, size: 1, index: 0, id })));
        assert.equal(decoded.batch.id, id);
        assert.deepEqual(
          decoded.accounts.map(({ kind, secret, name, issuer, algorithm, digits }) => ({ kind, secret: Array.from(secret), name, issuer, algorithm, digits })),
          accounts.map((account) => ({
            kind: account.type === 'TOTP' ? 'totp' : 'hotp',
            secret: Array.from(account.secret),
            name: account.name,
            issuer: account.issuer,
            algorithm: ALGORITHM_NAMES[account.algorithm],
            digits: account.digits,
          })),
        );
      }),
    );
  });
});
