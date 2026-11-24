/**
 * Implémentation de référence des tests différentiels, indépendante du code testé : HMAC de node:crypto
 * (et non WebCrypto), compteur écrit par Buffer, troncature recopiée octet par octet du code Java
 * de la RFC 4226 (annexe C).
 */
import { createHmac } from 'node:crypto';
import type { OtpAlgorithm } from '../../../../src/core/otp/otp-parameters.ts';

const NODE_HASH_NAMES: Readonly<Record<OtpAlgorithm, string>> = {
  'SHA-1': 'sha1',
  'SHA-256': 'sha256',
  'SHA-512': 'sha512',
};

export function referenceHotp(secret: Uint8Array, algorithm: OtpAlgorithm, counter: bigint, digits: number): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(counter);
  const hash = createHmac(NODE_HASH_NAMES[algorithm], secret).update(message).digest();
  const byteAt = (index: number): number => hash.readUInt8(index);
  const offset = byteAt(hash.length - 1) & 0xf;
  const binary =
    ((byteAt(offset) & 0x7f) << 24) | (byteAt(offset + 1) << 16) | (byteAt(offset + 2) << 8) | byteAt(offset + 3);
  return String(binary % 10 ** digits).padStart(digits, '0');
}
