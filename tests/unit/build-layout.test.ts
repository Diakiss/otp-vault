import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compareFileLists, ENTRY_POINTS, expectedDistFiles, iconPath, STATIC_FILES } from '../../scripts/lib/build-layout.ts';
import { ICON_SIZES } from '../../scripts/lib/icon.ts';

describe('contenu attendu de dist/', () => {
  it('liste les scripts, les fichiers statiques, le .wasm et les icônes, triés', () => {
    const files = expectedDistFiles('lecteur.wasm');
    assert.deepEqual(files, [...files].sort());
    for (const name of Object.keys(ENTRY_POINTS)) {
      assert.ok(files.includes(`${name}.js`), name);
    }
    for (const name of Object.keys(STATIC_FILES)) {
      assert.ok(files.includes(name), name);
    }
    assert.ok(files.includes('lecteur.wasm'));
    assert.deepEqual(
      ICON_SIZES.map(iconPath).filter((icon) => files.includes(icon)),
      ['icons/16.png', 'icons/32.png', 'icons/48.png', 'icons/128.png'],
    );
    assert.equal(files.length, Object.keys(ENTRY_POINTS).length + Object.keys(STATIC_FILES).length + 1 + ICON_SIZES.length);
  });

  it('signale les fichiers manquants et les fichiers en trop', () => {
    assert.deepEqual(compareFileLists(['a.js', 'b.js', 'carte.map'], ['a.js', 'b.js', 'c.js']), { missing: ['c.js'], unexpected: ['carte.map'] });
    assert.deepEqual(compareFileLists(['a.js'], ['a.js']), { missing: [], unexpected: [] });
  });
});
