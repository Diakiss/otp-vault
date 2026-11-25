import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALLOWED_MATCHES, normalizeMatch, scanSource } from '../../scripts/lib/bundle-rules.ts';

describe('scanSource : URL dans un gabarit (ADR-0012)', () => {
  it('ramène chaque interpolation à « ${} », quels que soient les noms de variables', () => {
    const first = scanSource('a.js', 'const u = `https://cdn.invalid/npm/x@1.0.0/dist/${n3[1]}/${e4}`;', undefined, []);
    const second = scanSource('a.js', 'const u = `https://cdn.invalid/npm/x@1.0.0/dist/${a[1]}/${b}`;', undefined, []);
    assert.deepEqual(
      first.map(({ value }) => value),
      ['https://cdn.invalid/npm/x@1.0.0/dist/${}/${}'],
    );
    assert.deepEqual(
      second.map(({ value }) => value),
      first.map(({ value }) => value),
    );
  });

  it('signale toujours un hôte dynamique', () => {
    assert.deepEqual(
      scanSource('a.js', 'fetch(`https://${hote}/collecte`);', undefined, []).map(({ value }) => value),
      ['https://${}/collecte'],
    );
    assert.equal(normalizeMatch('https://exemple.invalid/x'), 'https://exemple.invalid/x');
  });

  it('n\'excepte l\'URL de zxing-wasm que pour sa version exacte', () => {
    const exception = ALLOWED_MATCHES.find(({ value }) => value.includes('zxing-wasm'));
    assert.ok(exception);
    assert.deepEqual(scanSource('a.js', 'x = `https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.6/dist/${a}/${b}`;'), []);
    assert.equal(scanSource('a.js', 'x = `https://fastly.jsdelivr.net/npm/zxing-wasm@3.2.0/dist/${a}/${b}`;').length, 1);
  });
});
