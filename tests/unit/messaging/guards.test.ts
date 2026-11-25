import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { MAX_ACCOUNTS } from '../../../src/core/vault/vault-payload.ts';
import { parseRequest } from '../../../src/messaging/guards.ts';
import type { ImportedAccountDto, VaultRequest } from '../../../src/messaging/protocol.ts';
import { expectOk } from '../support/result.ts';

const ACCOUNT_ID = '0123456789abcdef0123456789abcdef';

/** Compte bien formé ; son secret est celui, public, des vecteurs de la RFC 6238. */
const DTO: ImportedAccountDto = {
  issuer: 'Exemple',
  account: 'alice@example.com',
  secret: Buffer.from('12345678901234567890').toString('base64'),
  algorithm: 'SHA-1',
  digits: 6,
  periodSeconds: 30,
};

/** Un message valable de chaque sorte. */
const VALID_REQUESTS: readonly VaultRequest[] = [
  { kind: 'vault/status' },
  { kind: 'vault/lock' },
  { kind: 'vault/erase' },
  { kind: 'settings/get' },
  { kind: 'codes/list', trigger: 'user' },
  { kind: 'codes/list', trigger: 'tick' },
  { kind: 'vault/create', passphrase: 'cheval correct pile agrafe' },
  { kind: 'vault/unlock', passphrase: '' },
  { kind: 'vault/change-passphrase', current: 'ancienne phrase', next: 'nouvelle phrase' },
  { kind: 'accounts/import', accounts: [DTO, { ...DTO, issuer: '', account: 'bob' }] },
  { kind: 'accounts/delete', id: ACCOUNT_ID },
  { kind: 'settings/update', settings: { inactivityMinutes: 15 } },
];

/** Message tel que reçu par le service worker : chrome.runtime le transporte en JSON. */
function overTheWire(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value)) as unknown;
}

function parseJson(text: string): unknown {
  return JSON.parse(text) as unknown;
}

/** Copie d'un objet sans l'une de ses clés. */
function without(record: object, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
}

function assertRefused(value: unknown, label = JSON.stringify(value)): void {
  assert.deepEqual(parseRequest(value), { ok: false, error: 'message-invalide' }, label);
}

const passphrases = fc.string({ maxLength: 64 });
const dtos: fc.Arbitrary<ImportedAccountDto> = fc.record({
  issuer: fc.string({ maxLength: 40 }),
  account: fc.string({ maxLength: 40 }),
  secret: fc.string({ maxLength: 40 }),
  algorithm: fc.string({ maxLength: 16 }),
  digits: fc.integer(),
  periodSeconds: fc.integer(),
});
const validRequests: fc.Arbitrary<VaultRequest> = fc.oneof(
  fc.constantFrom<VaultRequest>({ kind: 'vault/status' }, { kind: 'vault/lock' }, { kind: 'vault/erase' }, { kind: 'settings/get' }),
  fc.constantFrom<'user' | 'tick'>('user', 'tick').map((trigger): VaultRequest => ({ kind: 'codes/list', trigger })),
  fc
    .tuple(fc.constantFrom<'vault/create' | 'vault/unlock'>('vault/create', 'vault/unlock'), passphrases)
    .map(([kind, passphrase]): VaultRequest => ({ kind, passphrase })),
  fc.tuple(passphrases, passphrases).map(([current, next]): VaultRequest => ({ kind: 'vault/change-passphrase', current, next })),
  fc.array(dtos, { minLength: 1, maxLength: 5 }).map((accounts): VaultRequest => ({ kind: 'accounts/import', accounts })),
  fc.stringMatching(/^[0-9a-f]{32}$/).map((id): VaultRequest => ({ kind: 'accounts/delete', id })),
  fc.integer({ min: 1, max: 60 }).map((inactivityMinutes): VaultRequest => ({ kind: 'settings/update', settings: { inactivityMinutes } })),
);

describe('parseRequest', () => {
  it('accepte chaque sorte de message à la forme exacte, et en recopie le contenu', () => {
    for (const request of VALID_REQUESTS) {
      const parsed = expectOk(parseRequest(overTheWire(request)));
      assert.deepEqual(parsed, request);
    }
  });

  it('accepte tout message valable, quel que soit son contenu (propriété)', () => {
    fc.assert(
      fc.property(validRequests, (request) => {
        // fast-check crée parfois des objets sans prototype ; le parseur rend toujours des objets ordinaires,
        // comme ceux qu'apporte le transport JSON de chrome.runtime.
        assert.deepEqual(expectOk(parseRequest(request)), overTheWire(request));
      }),
      { numRuns: 500 },
    );
  });

  it('refuse ce qui n\'est pas un objet, ou une sorte de message inconnue', () => {
    for (const value of [undefined, null, 'vault/status', 42, true, [], [{ kind: 'vault/status' }], {}, { kind: 'vault/delete' }, { kind: 'VAULT/STATUS' }, { kind: 1 }, { kind: null }]) {
      assertRefused(value);
    }
  });

  it('refuse une clé en trop ou manquante, quelle que soit la sorte de message', () => {
    for (const request of VALID_REQUESTS) {
      assertRefused({ ...request, extra: 1 }, `${request.kind} + extra`);
      for (const key of Object.keys(request).filter((name) => name !== 'kind')) {
        assertRefused(without(request, key), `${request.kind} - ${key}`);
      }
    }
  });

  it('refuse une clé __proto__ ajoutée par JSON.parse', () => {
    assertRefused(parseJson('{"kind":"vault/status","__proto__":{"admin":true}}'));
    assertRefused(parseJson(`{"kind":"accounts/import","accounts":[{"__proto__":{},${JSON.stringify(DTO).slice(1)}]}`));
  });

  it('refuse un déclencheur, une phrase de passe ou des réglages de mauvaise forme', () => {
    assertRefused({ kind: 'codes/list', trigger: 'auto' });
    assertRefused({ kind: 'codes/list', trigger: 1 });
    assertRefused({ kind: 'vault/create', passphrase: 1234 });
    assertRefused({ kind: 'vault/unlock', passphrase: null });
    assertRefused({ kind: 'vault/change-passphrase', current: 'a', next: 2 });
    assertRefused({ kind: 'vault/change-passphrase', current: ['a'], next: 'b' });
    assertRefused({ kind: 'settings/update', settings: 15 });
    assertRefused({ kind: 'settings/update', settings: { inactivityMinutes: '15' } });
    assertRefused({ kind: 'settings/update', settings: { inactivityMinutes: 15, autre: true } });
  });

  it('borne les phrases de passe à 4 096 caractères', () => {
    const longest = 'a'.repeat(4096);
    expectOk(parseRequest({ kind: 'vault/unlock', passphrase: longest }));
    assertRefused({ kind: 'vault/unlock', passphrase: `${longest}a` }, '4 097 caractères');
    assertRefused({ kind: 'vault/change-passphrase', current: 'a', next: `${longest}a` }, 'nouvelle phrase de 4 097 caractères');
    assertRefused({ kind: 'vault/change-passphrase', current: `${longest}a`, next: 'a' }, 'ancienne phrase de 4 097 caractères');
  });

  it('n\'accepte comme identifiant de compte que 32 chiffres hexadécimaux minuscules', () => {
    for (const id of [ACCOUNT_ID.toUpperCase(), ACCOUNT_ID.slice(1), `${ACCOUNT_ID}0`, `${ACCOUNT_ID.slice(1)}g`, `${ACCOUNT_ID}\n`, 42]) {
      assertRefused({ kind: 'accounts/delete', id });
    }
  });

  it('accepte de 1 à 1 000 comptes à importer, pas plus', () => {
    assertRefused({ kind: 'accounts/import', accounts: [] });
    assertRefused({ kind: 'accounts/import', accounts: DTO });
    assertRefused({ kind: 'accounts/import', accounts: { length: 1, 0: DTO } });
    const most = Array.from({ length: MAX_ACCOUNTS }, () => DTO);
    expectOk(parseRequest({ kind: 'accounts/import', accounts: most }));
    assertRefused({ kind: 'accounts/import', accounts: [...most, DTO] }, `${MAX_ACCOUNTS + 1} comptes`);
  });

  it('refuse tout le message dès qu\'un compte est mal formé', () => {
    const malformed: readonly unknown[] = [
      null,
      'compte',
      { ...DTO, extra: 1 },
      { ...DTO, issuer: 7 },
      { ...DTO, account: null },
      { ...DTO, secret: ['SGVsbG8='] },
      { ...DTO, algorithm: 1 },
      { ...DTO, digits: '6' },
      { ...DTO, periodSeconds: '30' },
      { ...DTO, issuer: 'x'.repeat(1025) },
      { ...DTO, account: 'x'.repeat(1025) },
      { ...DTO, secret: 'A'.repeat(257) },
      { ...DTO, algorithm: 'S'.repeat(17) },
    ];
    for (const account of malformed) {
      assertRefused({ kind: 'accounts/import', accounts: [DTO, account] }, JSON.stringify(account).slice(0, 80));
    }
    for (const key of Object.keys(DTO)) {
      assertRefused({ kind: 'accounts/import', accounts: [without(DTO, key)] }, `compte sans ${key}`);
    }
    expectOk(parseRequest({ kind: 'accounts/import', accounts: [{ ...DTO, issuer: 'x'.repeat(1024), secret: 'A'.repeat(256), algorithm: 'S'.repeat(16) }] }));
  });

  it('ne lève jamais d\'exception et, s\'il accepte une valeur, la rend telle quelle (fuzzing)', () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        const parsed = parseRequest(value);
        if (parsed.ok) {
          assert.deepEqual(parsed.value, value);
        }
      }),
      { numRuns: 2000 },
    );
  });

  it('refuse un message valable auquel on ajoute une clé quelconque (fuzzing)', () => {
    fc.assert(
      fc.property(validRequests, fc.string(), fc.jsonValue(), (request, key, extra) => {
        fc.pre(!Object.hasOwn(request, key));
        assertRefused(overTheWire({ ...request, [key]: extra }));
      }),
      { numRuns: 500 },
    );
  });
});
