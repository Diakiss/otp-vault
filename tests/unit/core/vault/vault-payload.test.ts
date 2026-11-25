import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import type { RandomSource } from '../../../../src/core/crypto/random.ts';
import { createTotpParameters } from '../../../../src/core/otp/otp-parameters.ts';
import {
  decodePayload,
  EMPTY_PAYLOAD,
  encodePayload,
  MAX_ACCOUNTS,
  newAccountId,
  type VaultAccount,
} from '../../../../src/core/vault/vault-payload.ts';
import { encodeBase64 } from '../../../../src/shared/base64.ts';
import { ascii } from '../../support/bytes.ts';
import { expectOk } from '../../support/result.ts';
import { counterRandom } from './fakes.ts';

const ID = '0123456789abcdef0123456789abcdef';
const SECRET = Uint8Array.from({ length: 20 }, (_, index) => index + 1);
const ACCOUNT: VaultAccount = {
  id: ID,
  issuer: 'ExampleMail',
  account: 'alice@example.com',
  parameters: expectOk(createTotpParameters({ secret: SECRET, algorithm: 'SHA-256', digits: 8, periodSeconds: 60 })),
};
const STORED_ACCOUNT = {
  id: ID,
  issuer: 'ExampleMail',
  account: 'alice@example.com',
  secret: encodeBase64(SECRET),
  algorithm: 'SHA-256',
  digits: 8,
  periodSeconds: 60,
};

function documentWith(change: Record<string, unknown>): Uint8Array<ArrayBuffer> {
  return ascii(JSON.stringify({ version: 1, revision: 3, accounts: [STORED_ACCOUNT], ...change }));
}

function accountWith(change: Record<string, unknown>): Uint8Array<ArrayBuffer> {
  return documentWith({ accounts: [{ ...STORED_ACCOUNT, ...change }] });
}

describe('encodePayload et decodePayload', () => {
  it('relisent à l\'identique un contenu, vide ou non', () => {
    assert.deepEqual(expectOk(decodePayload(encodePayload(EMPTY_PAYLOAD))), EMPTY_PAYLOAD);
    assert.deepEqual(expectOk(decodePayload(encodePayload({ revision: 7, accounts: [ACCOUNT] }))), { revision: 7, accounts: [ACCOUNT] });
  });

  it('refusent un contenu qui n\'est ni de l\'UTF-8 ni du JSON valides', () => {
    for (const bytes of [Uint8Array.from([0xff, 0xfe]), ascii('pas du JSON'), ascii('')]) {
      assert.deepEqual(decodePayload(bytes), { ok: false, error: 'coffre-corrompu' });
    }
  });

  it('refusent une structure inattendue', () => {
    const changes: readonly Record<string, unknown>[] = [
      { version: 2 },
      { revision: -1 },
      { revision: 1.5 },
      { revision: '3' },
      { accounts: 'aucun' },
      { inattendu: true },
      { accounts: [STORED_ACCOUNT, STORED_ACCOUNT] },
    ];
    for (const change of changes) {
      assert.deepEqual(decodePayload(documentWith(change)), { ok: false, error: 'coffre-corrompu' }, JSON.stringify(change));
    }
  });

  it('refusent plus de 1 000 comptes', () => {
    const accounts = Array.from({ length: MAX_ACCOUNTS + 1 }, (_, index) => ({ ...STORED_ACCOUNT, id: index.toString(16).padStart(32, '0') }));
    assert.deepEqual(decodePayload(documentWith({ accounts })), { ok: false, error: 'coffre-corrompu' });
    assert.equal(expectOk(decodePayload(documentWith({ accounts: accounts.slice(1) }))).accounts.length, MAX_ACCOUNTS);
  });

  it('font repasser à chaque compte les règles des phases 2 et 3', () => {
    const changes: readonly Record<string, unknown>[] = [
      { id: ID.toUpperCase() },
      { id: ID.slice(1) },
      { secret: '@@@@' },
      { secret: '' },
      { digits: 7 },
      { algorithm: 'MD5' },
      { periodSeconds: 0 },
      { issuer: 42 },
      { inattendu: true },
    ];
    for (const change of changes) {
      assert.deepEqual(decodePayload(accountWith(change)), { ok: false, error: 'coffre-corrompu' }, JSON.stringify(change));
    }
  });

  it('nettoient de nouveau les libellés à la lecture', () => {
    const hidden = String.fromCodePoint(0x202e);
    const payload = expectOk(decodePayload(accountWith({ issuer: `${hidden}Example${hidden}Mail`, account: ' alice ' })));
    assert.deepEqual([payload.accounts[0]?.issuer, payload.accounts[0]?.account], ['ExampleMail', 'alice']);
  });

  it('ne lèvent jamais d\'exception, quels que soient les octets ou le JSON reçus', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 200 }), fc.jsonValue(), (bytes, json) => {
        assert.equal(typeof decodePayload(bytes).ok, 'boolean');
        assert.equal(typeof decodePayload(ascii(JSON.stringify(json))).ok, 'boolean');
        assert.equal(typeof decodePayload(documentWith({ accounts: [json] })).ok, 'boolean');
      }),
    );
  });
});

describe('newAccountId', () => {
  it('tire 32 chiffres hexadécimaux', () => {
    assert.match(newAccountId(counterRandom(), new Set()), /^[0-9a-f]{32}$/);
  });

  it('écarte un identifiant déjà pris', () => {
    const sequence = [new Uint8Array(16).fill(0xaa), new Uint8Array(16).fill(0xaa), new Uint8Array(16).fill(0xbb)];
    const repeating: RandomSource = { bytes: () => sequence.shift() ?? new Uint8Array(16) };
    const taken = new Set([newAccountId(repeating, new Set())]);
    assert.equal(newAccountId(repeating, taken), 'bb'.repeat(16));
  });
});
