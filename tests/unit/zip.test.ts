import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { crc32 } from 'node:zlib';
import fc from 'fast-check';
import { createZip, type ZipEntry } from '../../scripts/lib/zip.ts';

interface ReadEntry {
  readonly path: string;
  readonly data: string;
  readonly flags: number;
  readonly date: number;
}

/** Relit une archive par son répertoire central, en vérifiant tailles, CRC et en-têtes locaux. */
function readZip(archive: Uint8Array): ReadEntry[] {
  const bytes = Buffer.from(archive);
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  const count = bytes.readUInt16LE(end + 10);
  let offset = bytes.readUInt32LE(end + 16);
  const entries: ReadEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    assert.equal(bytes.readUInt32LE(offset), 0x02014b50);
    const flags = bytes.readUInt16LE(offset + 8);
    const method = bytes.readUInt16LE(offset + 10);
    const date = bytes.readUInt16LE(offset + 14);
    const checksum = bytes.readUInt32LE(offset + 16);
    const size = bytes.readUInt32LE(offset + 20);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const local = bytes.readUInt32LE(offset + 42);
    const name = bytes.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
    assert.equal(method, 0, 'stockage sans compression');
    assert.equal(bytes.readUInt32LE(local), 0x04034b50);
    const dataStart = local + 30 + bytes.readUInt16LE(local + 26);
    const data = bytes.subarray(dataStart, dataStart + size);
    assert.equal(crc32(data), checksum);
    entries.push({ path: name, data: data.toString('utf8'), flags, date });
    offset += 46 + nameLength;
  }
  return entries;
}

function entry(path: string, text: string): ZipEntry {
  return { path, data: Buffer.from(text, 'utf8') };
}

describe('createZip', () => {
  it('range les fichiers par chemin, sans compression, avec une date fixe et des noms en UTF-8', () => {
    const entries = readZip(createZip([entry('popup.js', 'b'), entry('icons/16.png', 'a'), entry('été.txt', 'c')]));
    assert.deepEqual(
      entries.map(({ path, data }) => [path, data]),
      [
        ['icons/16.png', 'a'],
        ['popup.js', 'b'],
        ['été.txt', 'c'],
      ],
    );
    for (const { flags, date } of entries) {
      assert.equal(flags, 0x0800);
      assert.equal(date, (1 << 5) | 1);
    }
  });

  it('donne les mêmes octets quel que soit l\'ordre des fichiers (propriété)', () => {
    const files = [entry('a.js', 'un'), entry('b/c.css', 'deux'), entry('d.wasm', 'trois'), entry('manifest.json', '{}')];
    const reference = createZip(files);
    fc.assert(
      fc.property(fc.shuffledSubarray(files, { minLength: files.length, maxLength: files.length }), (shuffled) => {
        assert.deepEqual(createZip(shuffled), reference);
      }),
      { numRuns: 30 },
    );
  });

  it('refuse un chemin absolu, remontant, vide ou en double', () => {
    for (const path of ['/etc/passwd', '../hors.txt', 'a/../b', 'a\\b', '', 'a//b', './a']) {
      assert.throws(() => createZip([entry(path, 'x')]), RangeError, path);
    }
    assert.throws(() => createZip([entry('a.js', '1'), entry('a.js', '2')]), RangeError);
  });

  it('refuse de dépasser les 65 535 fichiers du format simple, plutôt que de tronquer le compte', () => {
    const files = Array.from({ length: 65_536 }, (_, index) => ({ path: `f${String(index)}`, data: new Uint8Array(0) }));
    assert.throws(() => createZip(files), RangeError);
  });

  it('produit une archive vide valable', () => {
    assert.deepEqual(readZip(createZip([])), []);
  });
});
