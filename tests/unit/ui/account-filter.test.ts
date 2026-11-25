import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { filterAccounts, searchKey } from '../../../src/ui/popup/account-filter.ts';

const ACCOUNTS = [
  { issuer: 'Écureuil Bank', account: 'alice@example.com' },
  { issuer: 'Exemple', account: 'bob' },
  { issuer: '', account: 'serveur-maison' },
] as const;

const accounts = fc.array(fc.record({ issuer: fc.string({ maxLength: 12 }), account: fc.string({ maxLength: 12 }) }), { maxLength: 12 });

describe('searchKey', () => {
  it('ignore la casse et les accents, composés ou décomposés', () => {
    assert.equal(searchKey('Écureuil'), 'ecureuil');
    assert.equal(searchKey(`E${String.fromCodePoint(0x301)}CUREUIL`), 'ecureuil');
  });
});

describe('filterAccounts', () => {
  it('cherche dans l\'émetteur et le nom, chaque mot devant apparaître', () => {
    assert.deepEqual(filterAccounts(ACCOUNTS, 'ecureuil'), [ACCOUNTS[0]]);
    assert.deepEqual(filterAccounts(ACCOUNTS, 'EXAMPLE'), [ACCOUNTS[0]]);
    assert.deepEqual(filterAccounts(ACCOUNTS, 'ex'), [ACCOUNTS[0], ACCOUNTS[1]]);
    assert.deepEqual(filterAccounts(ACCOUNTS, 'exemple bob'), [ACCOUNTS[1]]);
    assert.deepEqual(filterAccounts(ACCOUNTS, 'exemple alice'), []);
    assert.deepEqual(filterAccounts(ACCOUNTS, 'maison'), [ACCOUNTS[2]]);
    assert.deepEqual(filterAccounts(ACCOUNTS, 'introuvable'), []);
  });

  it('rend toute la liste pour une recherche vide ou faite d\'espaces', () => {
    assert.equal(filterAccounts(ACCOUNTS, ''), ACCOUNTS);
    assert.equal(filterAccounts(ACCOUNTS, '   '), ACCOUNTS);
  });

  it('rend une sous-liste dans l\'ordre d\'origine, stable si l\'on filtre à nouveau (propriété)', () => {
    fc.assert(
      fc.property(accounts, fc.string({ maxLength: 6 }), (list, query) => {
        const result = filterAccounts(list, query);
        let cursor = 0;
        for (const entry of result) {
          cursor = list.indexOf(entry, cursor) + 1;
          assert.ok(cursor > 0, 'Chaque résultat vient de la liste, dans l\'ordre.');
        }
        assert.deepEqual(filterAccounts(result, query), result);
      }),
      { numRuns: 300 },
    );
  });
});
