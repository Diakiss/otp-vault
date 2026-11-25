/**
 * Fabrique des exports Google Authenticator et des liens otpauth:// SYNTHÉTIQUES, sans aucun vrai secret
 * (repris du banc d'essai de la phase 0). Sert aux tests unitaires, puis aux tests de bout en bout (phase 6).
 */
import { encodeBase32 } from '../../src/core/otp/base32.ts';
import { bytesField, varintField } from './protobuf-writer.ts';

export const ALGORITHM_CODES = { SHA1: 1, SHA256: 2, SHA512: 3, MD5: 4 } as const;
export const DIGIT_COUNT_CODES = { 6: 1, 8: 2 } as const;
export const OTP_TYPE_CODES = { HOTP: 1, TOTP: 2 } as const;

export interface FixtureAccount {
  readonly secret: Uint8Array;
  readonly name: string;
  readonly issuer: string;
  readonly algorithm: keyof typeof ALGORITHM_CODES;
  readonly digits: keyof typeof DIGIT_COUNT_CODES;
  readonly type: keyof typeof OTP_TYPE_CODES;
  readonly counter: number;
}

export interface FixtureBatch {
  readonly accounts: readonly FixtureAccount[];
  readonly size: number;
  readonly index: number;
  /** Entier de 32 bits ; un négatif est codé sur 10 octets, comme le fait Google Authenticator. */
  readonly id: number;
  readonly version?: number;
}

/** Champ entier omis s'il vaut 0, comme le fait protobuf 3. */
function integerField(fieldNumber: number, value: number): number[] {
  return value === 0 ? [] : varintField(fieldNumber, BigInt(value));
}

function textField(fieldNumber: number, text: string): number[] {
  return text === '' ? [] : bytesField(fieldNumber, new TextEncoder().encode(text));
}

export function encodeOtpParameters(account: FixtureAccount): Uint8Array<ArrayBuffer> {
  return Uint8Array.from([
    ...bytesField(1, account.secret),
    ...textField(2, account.name),
    ...textField(3, account.issuer),
    ...integerField(4, ALGORITHM_CODES[account.algorithm]),
    ...integerField(5, DIGIT_COUNT_CODES[account.digits]),
    ...integerField(6, OTP_TYPE_CODES[account.type]),
    ...integerField(7, account.counter),
  ]);
}

export function encodeMigrationPayload(batch: FixtureBatch): Uint8Array<ArrayBuffer> {
  return Uint8Array.from([
    ...batch.accounts.flatMap((account) => bytesField(1, encodeOtpParameters(account))),
    ...integerField(2, batch.version ?? 1),
    ...integerField(3, batch.size),
    ...integerField(4, batch.index),
    ...integerField(5, batch.id),
  ]);
}

/** Lien tel que l'export l'affiche : base64 standard, puis encodage URL (`+`, `/` et `=`). */
export function toMigrationUri(payload: Uint8Array): string {
  return `otpauth-migration://offline?data=${encodeURIComponent(Buffer.from(payload).toString('base64'))}`;
}

/** Lien otpauth:// ; chaque valeur est encodée selon la RFC 3986 (une espace devient %20, jamais +). */
export function toOtpauthUri(account: FixtureAccount, periodSeconds: number): string {
  const label = `${encodeURIComponent(account.issuer)}:${encodeURIComponent(account.name)}`;
  const query = [
    `secret=${encodeBase32(account.secret).replace(/=+$/, '')}`,
    `issuer=${encodeURIComponent(account.issuer)}`,
    `algorithm=${account.algorithm}`,
    `digits=${account.digits}`,
    `period=${periodSeconds}`,
  ].join('&');
  return `otpauth://${account.type.toLowerCase()}/${label}?${query}`;
}
