import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { addToBatch, batchAccounts, isBatchComplete, startBatch, type BatchState } from '../../../../src/core/import/batch-assembler.ts';
import { toImportEntry } from '../../../../src/core/import/import-entry.ts';
import { parseImportLink, type ImportLink } from '../../../../src/core/import/import-link.ts';
import type { MigrationPayload } from '../../../../src/core/import/migration-payload.ts';
import { MAX_LINK_LENGTH } from '../../../../src/core/import/uri-query.ts';
import { encodeMigrationPayload, toMigrationUri, type FixtureAccount } from '../../../fixtures/migration-encoder.ts';
import { expectOk } from '../../support/result.ts';
import { REAL_EXPORTS } from './real-exports.ts';

const KEY = Uint8Array.from({ length: 20 }, (_, index) => index + 1);
/** Comptes fictifs : émetteurs inventés, comme dans le banc d'essai de la phase 0. */
const ACCOUNTS: readonly FixtureAccount[] = [
  { secret: KEY, name: 'ExampleMail:alice@example.com', issuer: 'ExampleMail', algorithm: 'SHA1', digits: 6, type: 'TOTP', counter: 0 },
  { secret: KEY, name: 'bob', issuer: 'AcmeCloud', algorithm: 'SHA256', digits: 8, type: 'TOTP', counter: 0 },
  { secret: KEY, name: 'compteur', issuer: 'SampleGit', algorithm: 'SHA1', digits: 6, type: 'HOTP', counter: 3 },
  { secret: KEY, name: 'ancien', issuer: 'FooChat', algorithm: 'MD5', digits: 6, type: 'TOTP', counter: 0 },
  { secret: KEY, name: 'DemoBank:carol', issuer: '', algorithm: 'SHA512', digits: 6, type: 'TOTP', counter: 0 },
];
const PREFIXES = ['', 'otpauth://', 'otpauth://totp/', 'otpauth-migration://offline?', 'otpauth-migration://offline?data='];

function expectMigration(link: ImportLink): MigrationPayload {
  if (link.format !== 'migration') {
    assert.fail(`Export attendu, lien ${link.format} obtenu`);
  }
  return link.payload;
}

describe('parseImportLink', () => {
  it('reconnaît chaque export réel de Google Authenticator', () => {
    for (const realExport of REAL_EXPORTS) {
      assert.equal(expectOk(parseImportLink(realExport.link)).format, 'migration', realExport.description);
    }
  });

  it('reconnaît un lien otpauth://', () => {
    const link = expectOk(parseImportLink('otpauth://totp/Example:alice@google.com?secret=JBSWY3DPEHPK3PXP&issuer=Example'));
    assert.equal(link.format, 'otpauth');
  });

  it('ignore les espaces et les sauts de ligne autour d\'un lien collé', () => {
    const [first] = REAL_EXPORTS;
    assert.ok(first);
    assert.equal(expectOk(parseImportLink(`  \n${first.link}\r\n `)).format, 'migration');
  });

  it('refuse tout autre texte', () => {
    for (const text of ['', 'bonjour', 'https://example.com', 'otpauth-migration://online?data=AA', 'OTPAUTH://totp/x?secret=JBSWY3DP']) {
      assert.deepEqual(parseImportLink(text), { ok: false, error: 'lien-non-reconnu' }, text);
    }
  });

  it('refuse un texte de plus de 8 Kio avant toute analyse', () => {
    assert.deepEqual(parseImportLink(' '.repeat(MAX_LINK_LENGTH + 1)), { ok: false, error: 'lien-trop-long' });
  });

  it('transmet l\'erreur du format reconnu', () => {
    assert.deepEqual(parseImportLink('otpauth-migration://offline?data=@@'), { ok: false, error: 'base64-invalide' });
    assert.deepEqual(parseImportLink('otpauth://totp/alice?issuer=Acme'), { ok: false, error: 'parametre-absent' });
  });

  it('parcours complet : un export en 3 QR, lus dans le désordre et en double, donne l\'aperçu attendu', () => {
    const parts = [ACCOUNTS.slice(0, 2), ACCOUNTS.slice(2, 4), ACCOUNTS.slice(4)];
    const links = parts.map((accounts, index) => toMigrationUri(encodeMigrationPayload({ accounts, size: 3, index, id: -42 })));
    let state: BatchState | undefined;
    for (const index of [1, 2, 1, 0]) {
      const link = links[index];
      assert.ok(link !== undefined);
      const payload = expectMigration(expectOk(parseImportLink(link)));
      state = state === undefined ? startBatch(payload) : expectOk(addToBatch(state, payload));
    }
    assert.ok(state !== undefined && isBatchComplete(state));
    const preview = batchAccounts(state)
      .map(toImportEntry)
      .map((entry) => (entry.status === 'pret' ? `${entry.issuer} / ${entry.account}` : `refusé : ${entry.reason}`));
    assert.deepEqual(preview, [
      'ExampleMail / alice@example.com',
      'AcmeCloud / bob',
      'refusé : hotp-non-pris-en-charge',
      'refusé : algorithme-non-pris-en-charge',
      'DemoBank / carol',
    ]);
  });

  it('ne lève jamais d\'exception, quel que soit le texte reçu', () => {
    fc.assert(
      fc.property(fc.constantFrom(...PREFIXES), fc.string({ unit: 'binary', maxLength: 300 }), (prefix, rest) => {
        assert.equal(typeof parseImportLink(prefix + rest).ok, 'boolean');
      }),
      { numRuns: 500 },
    );
  });
});
