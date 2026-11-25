/**
 * Calcul TOTP de référence (RFC 4226 et 6238), indépendant du code de l'extension : il repose sur le HMAC de Node et
 * sert à vérifier les codes affichés par l'interface.
 */
import { createHmac } from 'node:crypto';
import type { ImportedAccountDto } from '../../../src/messaging/protocol.ts';

const NODE_HASHES: ReadonlyMap<string, string> = new Map([
  ['SHA-1', 'sha1'],
  ['SHA-256', 'sha256'],
  ['SHA-512', 'sha512'],
]);

export function referenceCode(account: ImportedAccountDto, atMs: number): string {
  const hash = NODE_HASHES.get(account.algorithm);
  if (hash === undefined) {
    throw new Error(`Algorithme inattendu : ${account.algorithm}`);
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(atMs / 1000 / account.periodSeconds)));
  const digest = createHmac(hash, Buffer.from(account.secret, 'base64')).update(counter).digest();
  const offset = digest.readUInt8(digest.length - 1) & 0x0f;
  const truncated = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(truncated % 10 ** account.digits).padStart(account.digits, '0');
}

/**
 * Codes valables entre deux instants : une page peut afficher, une fraction de seconde, le code de la fenêtre qui
 * vient de s'achever, le temps de l'actualiser.
 */
export function referenceCodesBetween(account: ImportedAccountDto, fromMs: number, toMs: number): ReadonlySet<string> {
  return new Set([referenceCode(account, fromMs), referenceCode(account, toMs)]);
}
