import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { parseQuery, percentDecode } from '../../../../src/core/import/uri-query.ts';
import { expectOk } from '../../support/result.ts';

const NEAR_QUERY_CHARS = Array.from('ab=&%+2FZé ');

describe('percentDecode', () => {
  it('décode l\'encodage URL, UTF-8 compris', () => {
    assert.deepEqual(percentDecode('caf%C3%A9%20%2B'), { ok: true, value: 'café +' });
  });

  it('garde le + tel quel, comme le veut la RFC 3986', () => {
    assert.deepEqual(percentDecode('a+b'), { ok: true, value: 'a+b' });
  });

  it('refuse une séquence mal formée ou un UTF-8 invalide', () => {
    for (const text of ['%', '%2', '%ZZ', '%C3', '%C3%28', '%ED%A0%80']) {
      assert.deepEqual(percentDecode(text), { ok: false, error: 'encodage-url-invalide' }, text);
    }
  });
});

describe('parseQuery', () => {
  it('lit les paramètres décodés, sans changer + en espace', () => {
    const parameters = expectOk(parseQuery('data=Zm9v%2Bv+w%3D&issuer=Acme%20Corp&vide=&seul'));
    assert.deepEqual(Object.fromEntries(parameters), { data: 'Zm9v+v+w=', issuer: 'Acme Corp', vide: '', seul: '' });
  });

  it('ignore les segments vides', () => {
    assert.deepEqual(Object.fromEntries(expectOk(parseQuery('&a=1&&b=2&'))), { a: '1', b: '2' });
  });

  it('refuse un paramètre répété, même écrit différemment', () => {
    assert.deepEqual(parseQuery('secret=A&secret=B'), { ok: false, error: 'parametre-en-double' });
    assert.deepEqual(parseQuery('secret=A&s%65cret=B'), { ok: false, error: 'parametre-en-double' });
  });

  it('refuse un nom ou une valeur mal encodés', () => {
    assert.deepEqual(parseQuery('a=%ZZ'), { ok: false, error: 'encodage-url-invalide' });
    assert.deepEqual(parseQuery('%ZZ=1'), { ok: false, error: 'encodage-url-invalide' });
  });

  it('ne lève jamais d\'exception, quelle que soit la chaîne reçue', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ unit: 'binary' }), fc.string({ unit: fc.constantFrom(...NEAR_QUERY_CHARS) })), (query) => {
        assert.equal(typeof parseQuery(query).ok, 'boolean');
      }),
    );
  });
});
