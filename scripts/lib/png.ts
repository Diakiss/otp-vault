/**
 * Encodeur PNG minimal, sans dépendance (ADR-0013) : niveaux de gris ou RGBA sur 8 bits, sans filtre ni entrelacement.
 * Les données sont stockées sans compression (blocs « stored » de zlib) : les octets produits ne dépendent pas de la
 * version de zlib, ce qui rend le paquet de l'extension reproductible d'une machine à l'autre.
 */
import { crc32 } from 'node:zlib';

const SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const COLOR_TYPES = { gray: 0, rgba: 6 } as const;
const CHANNELS = { gray: 1, rgba: 4 } as const;
/** Taille maximale d'un bloc « stored » de deflate. */
const MAX_STORED_BLOCK = 65_535;
const ADLER_MODULUS = 65_521;

export type PngColor = keyof typeof COLOR_TYPES;

function uint32(value: number): Buffer {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value >>> 0);
  return bytes;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  return Buffer.concat([uint32(data.length), body, uint32(crc32(body))]);
}

function adler32(data: Uint8Array): number {
  let low = 1;
  let high = 0;
  for (const byte of data) {
    low = (low + byte) % ADLER_MODULUS;
    high = (high + low) % ADLER_MODULUS;
  }
  return ((high << 16) | low) >>> 0;
}

/** Flux zlib (RFC 1950) fait de blocs « stored » (RFC 1951, § 3.2.4) : aucune compression, aucun choix variable. */
export function storedZlib(data: Uint8Array): Uint8Array {
  const blocks: Buffer[] = [Buffer.from([0x78, 0x01])];
  let offset = 0;
  do {
    const length = Math.min(MAX_STORED_BLOCK, data.length - offset);
    const last = offset + length >= data.length;
    const header = Buffer.alloc(5);
    header.writeUInt8(last ? 1 : 0, 0);
    header.writeUInt16LE(length, 1);
    header.writeUInt16LE(~length & 0xffff, 3);
    blocks.push(header, Buffer.from(data.subarray(offset, offset + length)));
    offset += length;
  } while (offset < data.length);
  blocks.push(uint32(adler32(data)));
  return Buffer.concat(blocks);
}

/** Image PNG à partir de ses pixels, ligne après ligne, sur `CHANNELS[color]` octets chacun. */
export function encodePng(width: number, height: number, color: PngColor, pixels: Uint8Array): Uint8Array {
  const channels = CHANNELS[color];
  const lineLength = width * channels;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || pixels.length !== lineLength * height) {
    throw new RangeError(`Image ${String(width)} × ${String(height)} incohérente avec ${String(pixels.length)} octets de pixels`);
  }
  const rows = Buffer.alloc((lineLength + 1) * height);
  for (let y = 0; y < height; y += 1) {
    // Le premier octet de chaque ligne vaut 0 : aucun filtre.
    rows.set(pixels.subarray(y * lineLength, (y + 1) * lineLength), y * (lineLength + 1) + 1);
  }
  const header = Buffer.concat([uint32(width), uint32(height), Buffer.from([8, COLOR_TYPES[color], 0, 0, 0])]);
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', storedZlib(rows)), chunk('IEND', new Uint8Array(0))]);
}
