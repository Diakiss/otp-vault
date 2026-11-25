import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inflateSync } from 'node:zlib';
import { iconColor, iconPixels, iconPng, ICON_SIZES } from '../../scripts/lib/icon.ts';

function pixel(pixels: Uint8Array, size: number, x: number, y: number): readonly number[] {
  const offset = (y * size + x) * 4;
  return [...pixels.subarray(offset, offset + 4)];
}

describe('icône de l\'extension', () => {
  it('dessine un cadenas blanc, troué, sur un carré arrondi bleu aux coins transparents', () => {
    assert.deepEqual(iconColor(0.01, 0.01), [0, 0, 0, 0]);
    assert.deepEqual(iconColor(0.1, 0.5), [0x2f, 0x5d, 0x8a, 255]);
    assert.deepEqual(iconColor(0.35, 0.7), [255, 255, 255, 255]);
    assert.deepEqual(iconColor(0.5, 0.6), [0x2f, 0x5d, 0x8a, 255], 'trou de serrure');
    assert.deepEqual(iconColor(0.5, 0.25), [255, 255, 255, 255], 'anse');
    assert.deepEqual(iconColor(0.5, 0.4), [0x2f, 0x5d, 0x8a, 255], 'intérieur de l\'anse');
  });

  it('adoucit les bords, en gardant opaques l\'intérieur et transparents les coins', () => {
    const size = 128;
    const pixels = iconPixels(size);
    assert.deepEqual(pixel(pixels, size, 0, 0), [0, 0, 0, 0]);
    assert.deepEqual(pixel(pixels, size, 45, 90), [255, 255, 255, 255]);
    const edge = pixels.filter((_, index) => index % 4 === 3).filter((alpha) => alpha > 0 && alpha < 255);
    assert.ok(edge.length > 0, 'des pixels à demi transparents sur le bord arrondi');
  });

  it('produit, pour chaque taille du manifest, un PNG RGBA identique d\'une construction à l\'autre', () => {
    assert.deepEqual([...ICON_SIZES], [16, 32, 48, 128]);
    for (const size of ICON_SIZES) {
      const png = Buffer.from(iconPng(size));
      assert.equal(png.readUInt32BE(16), size);
      assert.equal(png.readUInt32BE(20), size);
      assert.equal(png[25], 6, 'RGBA');
      assert.deepEqual(iconPng(size), png);
      const idatLength = png.readUInt32BE(33);
      assert.equal(inflateSync(png.subarray(41, 41 + idatLength)).length, (size * 4 + 1) * size);
    }
  });
});
