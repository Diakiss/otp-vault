/**
 * Clé tirée du secret PRF de WebAuthn (ADR-0015). L'authentificateur ne livre ce secret, uniformément aléatoire,
 * qu'après l'empreinte : HKDF-SHA-256, avec un sel vide et une information fixe, en fait une clé AES-256-GCM non
 * extractible, propre à cet usage.
 */

/** Taille du secret PRF de WebAuthn (sortie de HMAC-SHA-256). */
export const PRF_SECRET_BYTES = 32;
const HKDF_INFO = new TextEncoder().encode('otp-vault/empreinte/v1');

export async function derivePrfKey(secret: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  if (secret.length !== PRF_SECRET_BYTES) {
    throw new RangeError(`Secret PRF de ${secret.length} octets : ${PRF_SECRET_BYTES} attendus`);
  }
  const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: HKDF_INFO },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
