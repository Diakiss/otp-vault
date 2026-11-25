import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toImportEntry, type ImportEntry, type RawAccount } from '../../../../src/core/import/import-entry.ts';
import type { AccountRejection } from '../../../../src/core/import/import-error.ts';

const RAW: RawAccount = {
  kind: 'totp',
  secret: new Uint8Array(20).fill(1),
  name: 'Acme:alice',
  issuer: '',
  algorithm: 'SHA-1',
  digits: 6,
  periodSeconds: 30,
};

function expectReady(entry: ImportEntry): Extract<ImportEntry, { status: 'pret' }> {
  if (entry.status !== 'pret') {
    assert.fail(`Compte refusé : ${entry.reason}`);
  }
  return entry;
}

describe('toImportEntry', () => {
  it('prépare un compte TOTP conforme, avec des libellés nettoyés', () => {
    const entry = expectReady(toImportEntry({ ...RAW, algorithm: 'SHA-256', digits: 8 }));
    assert.deepEqual({ issuer: entry.issuer, account: entry.account }, { issuer: 'Acme', account: 'alice' });
    assert.equal(entry.parameters.algorithm, 'SHA-256');
    assert.equal(entry.parameters.digits, 8);
    assert.equal(entry.parameters.periodSeconds, 30);
    assert.deepEqual(entry.parameters.secret, RAW.secret);
  });

  it('signale un compte HOTP sans l\'importer', () => {
    assert.deepEqual(toImportEntry({ ...RAW, kind: 'hotp' }), {
      status: 'refuse',
      issuer: 'Acme',
      account: 'alice',
      reason: 'hotp-non-pris-en-charge',
    });
  });

  it('refuse un type de compte inconnu', () => {
    assert.deepEqual(toImportEntry({ ...RAW, kind: 'inconnu' }), {
      status: 'refuse',
      issuer: 'Acme',
      account: 'alice',
      reason: 'type-inconnu',
    });
  });

  it('reprend le motif des règles d\'un compte (ADR-0007)', () => {
    const cases: readonly (readonly [Partial<RawAccount>, AccountRejection])[] = [
      [{ algorithm: 'MD5' }, 'algorithme-non-pris-en-charge'],
      [{ digits: 7 }, 'chiffres-non-pris-en-charge'],
      [{ secret: new Uint8Array(0) }, 'secret-vide'],
      [{ secret: new Uint8Array(129) }, 'secret-trop-long'],
      [{ periodSeconds: Number.NaN }, 'periode-invalide'],
    ];
    for (const [change, reason] of cases) {
      assert.deepEqual(toImportEntry({ ...RAW, ...change }), { status: 'refuse', issuer: 'Acme', account: 'alice', reason }, reason);
    }
  });
});
