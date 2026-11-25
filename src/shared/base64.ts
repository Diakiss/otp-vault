/**
 * Base64 standard (RFC 4648, § 4). Le décodage est strict, avec un remplissage `=` facultatif mais complet s'il est
 * présent : il reçoit des données non fiables (exports Google Authenticator, coffre relu) et renvoie un `Result`.
 */
import { err, ok, type Result } from './result.ts';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const PAD = '=';
const BITS_PER_CHAR = 6;
const BITS_PER_BYTE = 8;
const CHARS_PER_BLOCK = 4;
const CHAR_MASK = 0x3f;
/** Au plus 13 bits restent en attente (5 + 8) : le reste de l'accumulateur est inutile. */
const PENDING_MASK = 0x1fff;
/** Blocs de 4 caractères, puis un reste éventuel de 2 ou 3 caractères, complété ou non par `=`. */
const STRICT_BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}(?:==)?|[A-Za-z0-9+/]{3}=?)?$/;

export type Base64Error = 'base64-invalide';

/** Encode avec le remplissage `=`. Écrit à la main : `btoa` exigerait une chaîne binaire intermédiaire. */
export function encodeBase64(bytes: Uint8Array): string {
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

export function decodeBase64(text: string): Result<Uint8Array<ArrayBuffer>, Base64Error> {
  if (!STRICT_BASE64.test(text)) {
    return err('base64-invalide');
  }
  // `atob` ne peut plus échouer : l'expression ci-dessus n'a laissé passer que du base64 bien formé.
  return ok(Uint8Array.from(atob(text), (char) => char.charCodeAt(0)));
}
