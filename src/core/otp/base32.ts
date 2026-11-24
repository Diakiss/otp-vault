/**
 * Base32 (RFC 4648, § 6) : alphabet A–Z et 2–7, 8 caractères pour 5 octets.
 * Le décodage reçoit des données non fiables (secret d'un lien otpauth://, phase 3) :
 * il renvoie toujours un `Result` et ne lève jamais d'exception.
 */
import { err, ok, type Result } from '../../shared/result.ts';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PAD = '=';
const BITS_PER_CHAR = 5;
const BITS_PER_BYTE = 8;
const CHARS_PER_BLOCK = 8;
const CHAR_MASK = 0x1f;
const BYTE_MASK = 0xff;
/** Au plus 12 bits restent en attente (4 + 8 à l'encodage, 7 + 5 au décodage) : le reste est inutile. */
const PENDING_MASK = 0xfff;
/** Nombres de caractères utiles (modulo 8) qui ne correspondent à aucun nombre entier d'octets. */
const IMPOSSIBLE_REMAINDERS: ReadonlySet<number> = new Set([1, 3, 6]);
/**
 * Valeur de chaque caractère accepté, en majuscule comme en minuscule. Table ASCII explicite : aucune
 * conversion de casse Unicode, qui ferait passer « ı » pour « I » ou « ſ » pour « S ».
 */
const CHAR_VALUES: ReadonlyMap<string, number> = new Map(
  Array.from({ length: ALPHABET.length }, (_, value): [string, number][] => {
    const char = ALPHABET.charAt(value);
    return [
      [char, value],
      [char.toLowerCase(), value],
    ];
  }).flat(),
);

export type Base32Error = 'caractere-invalide' | 'longueur-invalide';

/** Encode en majuscules, avec le remplissage `=` prévu par la RFC. */
export function encodeBase32(bytes: Uint8Array): string {
  let output = '';
  let pending = 0;
  let pendingBits = 0;
  for (const byte of bytes) {
    pending = ((pending << BITS_PER_BYTE) | byte) & PENDING_MASK;
    pendingBits += BITS_PER_BYTE;
    while (pendingBits >= BITS_PER_CHAR) {
      pendingBits -= BITS_PER_CHAR;
      output += ALPHABET.charAt((pending >> pendingBits) & CHAR_MASK);
    }
  }
  if (pendingBits > 0) {
    output += ALPHABET.charAt((pending << (BITS_PER_CHAR - pendingBits)) & CHAR_MASK);
  }
  const remainder = output.length % CHARS_PER_BLOCK;
  return remainder === 0 ? output : output + PAD.repeat(CHARS_PER_BLOCK - remainder);
}

/**
 * Décode du base32, en majuscules ou en minuscules. Le remplissage `=` est facultatif mais, s'il est présent,
 * il doit compléter le dernier bloc. Les bits de remplissage du dernier caractère sont ignorés (RFC 4648, § 3.5).
 */
export function decodeBase32(text: string): Result<Uint8Array<ArrayBuffer>, Base32Error> {
  const dataLength = lengthWithoutPadding(text);
  const bytes = new Uint8Array(Math.floor((dataLength * BITS_PER_CHAR) / BITS_PER_BYTE));
  let pending = 0;
  let pendingBits = 0;
  let written = 0;
  for (let index = 0; index < dataLength; index += 1) {
    const value = CHAR_VALUES.get(text.charAt(index));
    if (value === undefined) {
      return err('caractere-invalide');
    }
    pending = ((pending << BITS_PER_CHAR) | value) & PENDING_MASK;
    pendingBits += BITS_PER_CHAR;
    if (pendingBits >= BITS_PER_BYTE) {
      pendingBits -= BITS_PER_BYTE;
      bytes[written] = (pending >> pendingBits) & BYTE_MASK;
      written += 1;
    }
  }
  return hasValidLength(dataLength, text.length - dataLength) ? ok(bytes) : err('longueur-invalide');
}

function lengthWithoutPadding(text: string): number {
  let length = text.length;
  while (length > 0 && text.charAt(length - 1) === PAD) {
    length -= 1;
  }
  return length;
}

/** Aucun caractère orphelin, et un remplissage absent ou qui complète exactement le dernier bloc. */
function hasValidLength(dataLength: number, paddingLength: number): boolean {
  const remainder = dataLength % CHARS_PER_BLOCK;
  if (IMPOSSIBLE_REMAINDERS.has(remainder)) {
    return false;
  }
  return paddingLength === 0 || (remainder > 0 && paddingLength === CHARS_PER_BLOCK - remainder);
}
