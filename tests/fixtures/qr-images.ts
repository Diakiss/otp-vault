/**
 * Images de QR synthétiques (ADR-0012) : PNG pour l'import par image, vidéo .y4m pour la caméra simulée de Chrome,
 * PNG uni sans aucun QR. Elles sont générées pendant les tests, avec le module d'écriture de zxing-wasm : aucune
 * image dans le dépôt, aucune dépendance de plus. Les textes encodés viennent de migration-encoder.ts.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';

/** Luminance d'un pixel, de 0 (noir) à 255 (blanc). */
export type Pixels = (x: number, y: number) => number;

export interface QrMatrix {
  /** Nombre de modules par côté, sans la marge. */
  readonly size: number;
  isDark(x: number, y: number): boolean;
}

const PNG_SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const WHITE = 255;
const BLACK = 0;

let writerReady = false;

function prepareWriter(): void {
  if (writerReady) {
    return;
  }
  const wasm = readFileSync(fileURLToPath(import.meta.resolve('zxing-wasm/writer/zxing_writer.wasm')));
  prepareZXingModule({ overrides: { wasmBinary: Uint8Array.from(wasm).buffer } });
  writerReady = true;
}

async function writeQr(text: string, scale: number): Promise<{ readonly png: Uint8Array; readonly matrix: QrMatrix }> {
  prepareWriter();
  const result = await writeBarcode(text, { format: 'QRCode', ecLevel: 'M', scale });
  if (result.error !== '' || result.image === null) {
    throw new Error(`QR impossible : ${result.error}`);
  }
  const { data, width } = result.symbol;
  return {
    png: new Uint8Array(await result.image.arrayBuffer()),
    matrix: { size: width, isDark: (x, y) => data[y * width + x] === BLACK },
  };
}

/** QR en PNG, tel que zxing-wasm le dessine, marge comprise. */
export async function qrPng(text: string, moduleSize: number): Promise<Uint8Array> {
  return (await writeQr(text, moduleSize)).png;
}

export async function qrMatrix(text: string): Promise<QrMatrix> {
  return (await writeQr(text, 1)).matrix;
}

/** Le QR en noir sur blanc, centré dans une image de `width` × `height` pixels, à `moduleSize` pixels par module. */
export function qrPixels(matrix: QrMatrix, width: number, height: number, moduleSize: number): Pixels {
  const side = matrix.size * moduleSize;
  const left = Math.floor((width - side) / 2);
  const top = Math.floor((height - side) / 2);
  return (x, y) => {
    const column = Math.floor((x - left) / moduleSize);
    const row = Math.floor((y - top) / moduleSize);
    const inside = x >= left && y >= top && column < matrix.size && row < matrix.size;
    return inside && matrix.isDark(column, row) ? BLACK : WHITE;
  };
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** PNG en niveaux de gris sur 8 bits, sans filtre ni entrelacement. */
export function grayPng(width: number, height: number, pixels: Pixels): Uint8Array {
  const stride = width + 1;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    // Le premier octet de chaque ligne vaut 0 : aucun filtre.
    for (let x = 0; x < width; x += 1) {
      rows[y * stride + 1 + x] = pixels(x, y);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8);
  return Buffer.concat([PNG_SIGNATURE, pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(rows)), pngChunk('IEND', new Uint8Array(0))]);
}

/** Image unie : aucun QR à y trouver. */
export function blankPng(width: number, height: number): Uint8Array {
  return grayPng(width, height, () => WHITE);
}

/** Vidéo YUV4MPEG2 (4:2:0) d'une seule image, que la caméra simulée de Chrome passe en boucle. */
export function y4mVideo(width: number, height: number, pixels: Pixels): Uint8Array {
  if (width % 2 !== 0 || height % 2 !== 0) {
    throw new RangeError('Une vidéo 4:2:0 exige une largeur et une hauteur paires');
  }
  const luma = Buffer.alloc(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      luma[y * width + x] = pixels(x, y);
    }
  }
  const neutralChroma = Buffer.alloc((width / 2) * (height / 2) * 2, 128);
  return Buffer.concat([Buffer.from(`YUV4MPEG2 W${String(width)} H${String(height)} F30:1 Ip A1:1 C420jpeg\nFRAME\n`, 'ascii'), luma, neutralChroma]);
}
