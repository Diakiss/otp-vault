/**
 * Parties chiffrées stockées en JSON (ADR-0009, ADR-0015) : octets en base64, relus avec des longueurs bornées,
 * vérifiées avant tout décodage. Partagé par l'enveloppe du coffre et par la copie de la DEK protégée par l'empreinte.
 */
import { decodeBase64, encodeBase64 } from '../../shared/base64.ts';
import { isRecordWithKeys } from '../../shared/guards.ts';
import { IV_BYTES, type SealedBox } from './aead.ts';

/** Clés attendues, triées (isRecordWithKeys). */
const BOX_KEYS = ['ciphertext', 'iv'];

/** Partie chiffrée sous forme stockée : IV et chiffré (étiquette comprise) en base64. */
export interface StoredBox {
  readonly iv: string;
  readonly ciphertext: string;
}

export function storeBox(box: SealedBox): StoredBox {
  return { iv: encodeBase64(box.iv), ciphertext: encodeBase64(box.ciphertext) };
}

/** Partie chiffrée relue : clés exactes, IV de 96 bits, chiffré de `minBytes` à `maxBytes` octets. */
export function readBox(value: unknown, minBytes: number, maxBytes: number): SealedBox | undefined {
  if (!isRecordWithKeys(value, BOX_KEYS)) {
    return undefined;
  }
  const iv = decodeBounded(value['iv'], IV_BYTES, IV_BYTES);
  const ciphertext = decodeBounded(value['ciphertext'], minBytes, maxBytes);
  return iv !== undefined && ciphertext !== undefined ? { iv, ciphertext } : undefined;
}

/** Octets d'un texte base64, de longueur bornée ; la longueur du texte est vérifiée avant tout décodage. */
export function decodeBounded(value: unknown, minBytes: number, maxBytes: number): Uint8Array<ArrayBuffer> | undefined {
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes / 3) * 4) {
    return undefined;
  }
  const bytes = decodeBase64(value);
  return bytes.ok && bytes.value.length >= minBytes && bytes.value.length <= maxBytes ? bytes.value : undefined;
}
