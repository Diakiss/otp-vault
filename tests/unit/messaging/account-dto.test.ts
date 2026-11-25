import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { createTotpParameters, MAX_SECRET_BYTES, OTP_ALGORITHMS, OTP_DIGITS, MAX_PERIOD_SECONDS } from '../../../src/core/otp/otp-parameters.ts';
import { toImportedAccountDto, toNewAccounts, type ReadyEntry } from '../../../src/messaging/account-dto.ts';
import { parseRequest } from '../../../src/messaging/guards.ts';
import type { ImportedAccountDto } from '../../../src/messaging/protocol.ts';
import { ascii } from '../support/bytes.ts';
import { expectOk } from '../support/result.ts';

function readyEntry(issuer: string, account: string, secret: Uint8Array, algorithm: string, digits: number, periodSeconds: number): ReadyEntry {
  return { status: 'pret', issuer, account, parameters: expectOk(createTotpParameters({ secret, algorithm, digits, periodSeconds })) };
}

/** Chemin réel d'un compte : la page l'envoie en JSON, le service worker valide la forme du message. */
function received(accounts: readonly ImportedAccountDto[]): readonly ImportedAccountDto[] {
  const request = expectOk(parseRequest(JSON.parse(JSON.stringify({ kind: 'accounts/import', accounts })) as unknown));
  if (request.kind !== 'accounts/import') {
    assert.fail(`Message inattendu : ${request.kind}`);
  }
  return request.accounts;
}

const RFC_SECRET = ascii('12345678901234567890');
const VALID_DTO: ImportedAccountDto = toImportedAccountDto(readyEntry('Exemple', 'alice@example.com', RFC_SECRET, 'SHA-1', 6, 30));

describe('toImportedAccountDto', () => {
  it('reprend les libellés et encode le secret en base64 standard', () => {
    const entry = readyEntry('Banque', 'bob', Uint8Array.of(0xde, 0xad, 0xbe, 0xef, 0xfb), 'SHA-256', 8, 60);
    assert.deepEqual(toImportedAccountDto(entry), {
      issuer: 'Banque',
      account: 'bob',
      secret: Buffer.from([0xde, 0xad, 0xbe, 0xef, 0xfb]).toString('base64'),
      algorithm: 'SHA-256',
      digits: 8,
      periodSeconds: 60,
    });
  });
});

describe('toNewAccounts', () => {
  it('rend, après le transport, exactement les comptes prêts de l\'aperçu (propriété)', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 40 }),
        fc.string({ maxLength: 40 }),
        fc.uint8Array({ minLength: 1, maxLength: MAX_SECRET_BYTES }),
        fc.constantFrom(...OTP_ALGORITHMS),
        fc.constantFrom(...OTP_DIGITS),
        fc.integer({ min: 1, max: MAX_PERIOD_SECONDS }),
        (issuer, account, secret, algorithm, digits, periodSeconds) => {
          const entry = readyEntry(issuer, account, secret, algorithm, digits, periodSeconds);
          const [converted] = expectOk(toNewAccounts(received([toImportedAccountDto(entry)])));
          // Le service worker efface le secret décodé : les paramètres validés doivent en garder leur propre copie.
          assert.deepEqual(converted, { issuer, account, parameters: entry.parameters });
        },
      ),
      { numRuns: 300 },
    );
  });

  it('convertit plusieurs comptes dans l\'ordre reçu', () => {
    const other = { ...VALID_DTO, issuer: 'Autre', algorithm: 'SHA-512', digits: 8 };
    const converted = expectOk(toNewAccounts([VALID_DTO, other]));
    assert.deepEqual(
      converted.map(({ issuer, parameters }) => [issuer, parameters.algorithm, parameters.digits]),
      [
        ['Exemple', 'SHA-1', 6],
        ['Autre', 'SHA-512', 8],
      ],
    );
  });

  it('refuse un compte dont le secret ou les paramètres ne respectent pas les règles du domaine', () => {
    const tooLong = Buffer.alloc(MAX_SECRET_BYTES + 1, 7).toString('base64');
    const invalid: readonly [string, ImportedAccountDto][] = [
      ['secret hors base64', { ...VALID_DTO, secret: '***' }],
      ['remplissage incorrect', { ...VALID_DTO, secret: 'SGVsbG8==' }],
      ['caractère isolé', { ...VALID_DTO, secret: 'A' }],
      ['secret vide', { ...VALID_DTO, secret: '' }],
      ['secret trop long', { ...VALID_DTO, secret: tooLong }],
      ['MD5', { ...VALID_DTO, algorithm: 'MD5' }],
      ['algorithme en minuscules', { ...VALID_DTO, algorithm: 'sha-1' }],
      ['7 chiffres', { ...VALID_DTO, digits: 7 }],
      ['chiffres non entiers', { ...VALID_DTO, digits: 6.5 }],
      ['période nulle', { ...VALID_DTO, periodSeconds: 0 }],
      ['période trop longue', { ...VALID_DTO, periodSeconds: MAX_PERIOD_SECONDS + 1 }],
      ['période non entière', { ...VALID_DTO, periodSeconds: 30.5 }],
      ['période négative', { ...VALID_DTO, periodSeconds: -30 }],
    ];
    for (const [label, dto] of invalid) {
      assert.deepEqual(toNewAccounts([dto]), { ok: false, error: 'message-invalide' }, label);
    }
  });

  it('refuse tout le message dès qu\'un seul compte est invalide', () => {
    assert.deepEqual(toNewAccounts([VALID_DTO, { ...VALID_DTO, algorithm: 'MD5' }]), { ok: false, error: 'message-invalide' });
    assert.deepEqual(toNewAccounts([{ ...VALID_DTO, secret: '***' }, VALID_DTO]), { ok: false, error: 'message-invalide' });
  });
});
