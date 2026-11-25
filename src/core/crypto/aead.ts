/**
 * Chiffrement authentifié AES-256-GCM par WebCrypto (plan initial, § 3 ; ADR-0009) : IV aléatoire de 96 bits à
 * chaque chiffrement, étiquette de 128 bits, données associées (AAD) authentifiées sans être chiffrées.
 */
import { err, ok, type Result } from '../../shared/result.ts';
import type { RandomSource } from './random.ts';

export const AEAD_KEY_BYTES = 32;
export const IV_BYTES = 12;
export const TAG_BYTES = 16;
const TAG_BITS = TAG_BYTES * 8;

/** Partie chiffrée : l'IV, puis le chiffré suivi de son étiquette d'authentification. */
export interface SealedBox {
  readonly iv: Uint8Array<ArrayBuffer>;
  readonly ciphertext: Uint8Array<ArrayBuffer>;
}

export type AeadError = 'authentification-echouee';

/** Clé AES-256-GCM non extractible : une fois importée, elle ne peut plus être relue, même par l'extension. */
export async function importAeadKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  if (raw.length !== AEAD_KEY_BYTES) {
    throw new RangeError(`Clé AES-256 de ${raw.length} octets : ${AEAD_KEY_BYTES} attendus`);
  }
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function sealBox(
  key: CryptoKey,
  plaintext: Uint8Array<ArrayBuffer>,
  additionalData: Uint8Array<ArrayBuffer>,
  random: RandomSource,
): Promise<SealedBox> {
  const iv = random.bytes(IV_BYTES);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData, tagLength: TAG_BITS }, key, plaintext);
  return { iv, ciphertext: new Uint8Array(ciphertext) };
}

/** Déchiffre en vérifiant l'étiquette : toute modification de l'IV, du chiffré ou des données associées échoue. */
export async function openBox(
  key: CryptoKey,
  box: SealedBox,
  additionalData: Uint8Array<ArrayBuffer>,
): Promise<Result<Uint8Array<ArrayBuffer>, AeadError>> {
  try {
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv, additionalData, tagLength: TAG_BITS }, key, box.ciphertext);
    return ok(new Uint8Array(plaintext));
  } catch (error) {
    // Une étiquette invalide lève une OperationError ; toute autre erreur trahit un défaut de programmation.
    if (error instanceof DOMException && error.name === 'OperationError') {
      return err('authentification-echouee');
    }
    throw error;
  }
}
