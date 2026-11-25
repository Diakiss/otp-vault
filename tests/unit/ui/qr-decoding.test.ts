import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { QR_READER_OPTIONS } from '../../../src/ui/import/qr-options.ts';
import { encodeMigrationPayload, toMigrationUri, type FixtureAccount } from '../../fixtures/migration-encoder.ts';
import { blankPng, grayPng, qrMatrix, qrPixels, qrPng, y4mVideo } from '../../fixtures/qr-images.ts';

const readerWasm = readFileSync(fileURLToPath(import.meta.resolve('zxing-wasm/reader/zxing_reader.wasm')));
prepareZXingModule({ overrides: { wasmBinary: Uint8Array.from(readerWasm).buffer } });

async function decode(image: Uint8Array): Promise<string | undefined> {
  const [first] = await readBarcodes(image, QR_READER_OPTIONS);
  return first?.isValid === true ? first.text : undefined;
}

/** Export synthétique de 10 comptes aux libellés longs : un QR dense, comme ceux de la phase 0 (ADR-0003). */
const DENSE_EXPORT = toMigrationUri(
  encodeMigrationPayload({
    accounts: Array.from(
      { length: 10 },
      (_, index): FixtureAccount => ({
        secret: Uint8Array.from({ length: 20 }, (__, position) => (index * 31 + position * 7) & 0xff),
        name: `compte-numero-${String(index)}@exemple-de-domaine.example`,
        issuer: `Émetteur ${String(index)}`,
        algorithm: 'SHA1',
        digits: 6,
        type: 'TOTP',
        counter: 0,
      }),
    ),
    size: 1,
    index: 0,
    id: 42,
  }),
);

describe('lecture des QR avec les réglages de l\'ADR-0003', () => {
  it('lit un export dense de 10 comptes, à 4 pixels par module', async () => {
    assert.equal(await decode(await qrPng(DENSE_EXPORT, 4)), DENSE_EXPORT);
  });

  it('relit le QR redessiné depuis sa matrice : sens des modules et encodeur PNG des tests', async () => {
    const matrix = await qrMatrix(DENSE_EXPORT);
    const side = (matrix.size + 8) * 4;
    assert.equal(await decode(grayPng(side, side, qrPixels(matrix, side, side, 4))), DENSE_EXPORT);
  });

  it('ne trouve rien dans une image unie', async () => {
    assert.equal(await decode(blankPng(64, 64)), undefined);
  });
});

describe('vidéo de la caméra simulée', () => {
  it('écrit une seule image YUV 4:2:0, à la taille attendue', () => {
    const video = y4mVideo(64, 32, () => 255);
    const header = 'YUV4MPEG2 W64 H32 F30:1 Ip A1:1 C420jpeg\nFRAME\n';
    assert.equal(Buffer.from(video.subarray(0, header.length)).toString('ascii'), header);
    assert.equal(video.length, header.length + 64 * 32 * 1.5);
    assert.throws(() => y4mVideo(63, 32, () => 0), RangeError);
  });
});
