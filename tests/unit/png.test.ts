import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { crc32, inflateSync } from 'node:zlib';
import fc from 'fast-check';
import { encodePng, storedZlib } from '../../scripts/lib/png.ts';

interface PngChunk {
  readonly type: string;
  readonly data: Buffer;
}

/** Relit les blocs d'un PNG en vérifiant chaque somme de contrôle. */
function readChunks(png: Uint8Array): PngChunk[] {
  const bytes = Buffer.from(png);
  assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunks: PngChunk[] = [];
  for (let offset = 8; offset < bytes.length; ) {
    const length = bytes.readUInt32BE(offset);
    const body = bytes.subarray(offset + 4, offset + 8 + length);
    assert.equal(bytes.readUInt32BE(offset + 8 + length), crc32(body), 'CRC du bloc');
    chunks.push({ type: body.subarray(0, 4).toString('ascii'), data: body.subarray(4) });
    offset += 12 + length;
  }
  return chunks;
}

describe('encodePng', () => {
  it('produit un PNG valable en niveaux de gris et en RGBA, aux pixels relus à l\'identique', () => {
    for (const [color, channels, type] of [
      ['gray', 1, 0],
      ['rgba', 4, 6],
    ] as const) {
      const pixels = Uint8Array.from({ length: 3 * 2 * channels }, (_, index) => (index * 37) & 0xff);
      const chunks = readChunks(encodePng(3, 2, color, pixels));
      assert.deepEqual(
        chunks.map(({ type: name }) => name),
        ['IHDR', 'IDAT', 'IEND'],
      );
      const ihdr = chunks[0]?.data ?? Buffer.alloc(0);
      assert.deepEqual([ihdr.readUInt32BE(0), ihdr.readUInt32BE(4), ihdr[8], ihdr[9]], [3, 2, 8, type]);
      const rows = inflateSync(chunks[1]?.data ?? Buffer.alloc(0));
      const lineLength = 3 * channels;
      for (let y = 0; y < 2; y += 1) {
        assert.equal(rows[y * (lineLength + 1)], 0, 'aucun filtre');
        assert.deepEqual([...rows.subarray(y * (lineLength + 1) + 1, (y + 1) * (lineLength + 1))], [...pixels.subarray(y * lineLength, (y + 1) * lineLength)]);
      }
    }
  });

  it('refuse des dimensions incohérentes avec les pixels', () => {
    assert.throws(() => encodePng(2, 2, 'gray', new Uint8Array(3)), RangeError);
    assert.throws(() => encodePng(0, 1, 'gray', new Uint8Array(0)), RangeError);
    assert.throws(() => encodePng(1.5, 2, 'rgba', new Uint8Array(12)), RangeError);
  });
});

describe('storedZlib', () => {
  it('donne un flux zlib que zlib relit à l\'identique, quelle que soit sa taille (propriété)', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 200_000 }), (data) => {
        assert.deepEqual(new Uint8Array(inflateSync(storedZlib(data))), data);
      }),
      { numRuns: 30 },
    );
  });

  it('découpe les longues données en blocs de 65 535 octets au plus', () => {
    const data = new Uint8Array(65_536);
    const stream = storedZlib(data);
    assert.equal(stream.length, 2 + (5 + 65_535) + (5 + 1) + 4);
    assert.deepEqual(new Uint8Array(inflateSync(stream)), data);
  });
});
