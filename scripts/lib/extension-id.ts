/**
 * ID d'une extension Chromium à partir de sa clé publique (ADR-0004).
 * Algorithme de Chromium : SHA-256 de la clé publique (DER, SubjectPublicKeyInfo),
 * 32 premiers chiffres hexadécimaux, chacun transposé de 0–f vers a–p.
 */
import { createHash } from 'node:crypto';

const ID_BYTES = 16;
const FIRST_LETTER = 'a'.charCodeAt(0);
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

export function extensionIdFromDigest(digest: Uint8Array): string {
  if (digest.length < ID_BYTES) {
    throw new RangeError(`Empreinte trop courte : ${digest.length} octets, ${ID_BYTES} attendus au minimum`);
  }
  let id = '';
  for (const byte of digest.subarray(0, ID_BYTES)) {
    id += String.fromCharCode(FIRST_LETTER + (byte >> 4), FIRST_LETTER + (byte & 0x0f));
  }
  return id;
}

export function extensionIdFromPublicKey(publicKeyBase64: string): string {
  if (publicKeyBase64.length % 4 !== 0 || !BASE64_PATTERN.test(publicKeyBase64)) {
    throw new TypeError('Clé publique invalide : base64 standard attendu');
  }
  const digest = createHash('sha256').update(Buffer.from(publicKeyBase64, 'base64')).digest();
  return extensionIdFromDigest(digest);
}
