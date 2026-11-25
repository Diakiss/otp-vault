/**
 * Archive zip déterministe (ADR-0013) : fichiers triés par chemin, stockés sans compression, date fixe (1980-01-01),
 * aucun attribut propre à la machine. Deux constructions identiques donnent donc la même empreinte SHA-256.
 * Au-delà des limites du format simple (65 535 fichiers, 4 Gio), Buffer refuse d'écrire la valeur (RangeError) :
 * l'archive n'est jamais tronquée en silence.
 */
import { crc32 } from 'node:zlib';

export interface ZipEntry {
  /** Chemin relatif, séparé par « / ». */
  readonly path: string;
  readonly data: Uint8Array;
}

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
/** Version 1.0 : stockage simple, sans compression. */
const VERSION = 10;
/** Bit 11 : noms en UTF-8. */
const UTF8_FLAG = 0x0800;
/** Date MS-DOS du 1er janvier 1980, la plus ancienne possible ; heure 00:00:00. */
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
const DOS_TIME = 0;

function checkPath(path: string): void {
  const unsafe = path === '' || path.startsWith('/') || path.includes('\\') || path.split('/').some((part) => part === '' || part === '.' || part === '..');
  if (unsafe) {
    throw new RangeError(`Chemin refusé dans l'archive : ${JSON.stringify(path)}`);
  }
}

function header(fields: readonly (readonly [number, 2 | 4])[]): Buffer {
  const bytes = Buffer.alloc(fields.reduce((total, [, size]) => total + size, 0));
  let offset = 0;
  for (const [value, size] of fields) {
    if (size === 2) {
      bytes.writeUInt16LE(value, offset);
    } else {
      bytes.writeUInt32LE(value, offset);
    }
    offset += size;
  }
  return bytes;
}

export function createZip(entries: readonly ZipEntry[]): Uint8Array {
  const sorted = [...entries].sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  sorted.forEach((entry, index) => {
    checkPath(entry.path);
    if (index > 0 && sorted[index - 1]?.path === entry.path) {
      throw new RangeError(`Chemin en double dans l'archive : ${entry.path}`);
    }
  });
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const { path, data } of sorted) {
    const name = Buffer.from(path, 'utf8');
    const checksum = crc32(data);
    const local = Buffer.concat([
      header([
        [LOCAL_HEADER, 4], [VERSION, 2], [UTF8_FLAG, 2], [0, 2], [DOS_TIME, 2], [DOS_DATE, 2],
        [checksum, 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2],
      ]),
      name,
      data,
    ]);
    centrals.push(
      Buffer.concat([
        header([
          [CENTRAL_HEADER, 4], [VERSION, 2], [VERSION, 2], [UTF8_FLAG, 2], [0, 2], [DOS_TIME, 2], [DOS_DATE, 2],
          [checksum, 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4],
        ]),
        name,
      ]),
    );
    locals.push(local);
    offset += local.length;
  }
  const directory = Buffer.concat(centrals);
  const end = header([
    [END_OF_CENTRAL_DIRECTORY, 4], [0, 2], [0, 2], [sorted.length, 2], [sorted.length, 2], [directory.length, 4], [offset, 4], [0, 2],
  ]);
  return Buffer.concat([...locals, directory, end]);
}
