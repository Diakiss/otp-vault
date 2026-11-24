/**
 * Encodeur protobuf minimal du `MigrationPayload` de Google Authenticator,
 * réservé à la génération de fixtures SYNTHÉTIQUES (aucun vrai secret).
 *
 * Schéma reconstruit par la communauté (non documenté par Google) :
 *   MigrationPayload { repeated OtpParameters otp_parameters = 1; int32 version = 2;
 *                      int32 batch_size = 3; int32 batch_index = 4; int32 batch_id = 5; }
 *   OtpParameters    { bytes secret = 1; string name = 2; string issuer = 3;
 *                      Algorithm algorithm = 4; DigitCount digits = 5; OtpType type = 6;
 *                      int64 counter = 7; }
 */

export const ALGORITHM_CODES = { SHA1: 1, SHA256: 2, SHA512: 3, MD5: 4 } as const;
export const DIGIT_COUNT_CODES = { 6: 1, 8: 2 } as const;
export const OTP_TYPE_CODES = { HOTP: 1, TOTP: 2 } as const;

export type AlgorithmName = keyof typeof ALGORITHM_CODES;
export type DigitCount = keyof typeof DIGIT_COUNT_CODES;
export type OtpTypeName = keyof typeof OTP_TYPE_CODES;

export interface OtpParametersInput {
  readonly secret: Uint8Array;
  readonly name: string;
  readonly issuer: string;
  readonly algorithm: AlgorithmName;
  readonly digits: DigitCount;
  readonly type: OtpTypeName;
  /** 0 pour un compte TOTP. */
  readonly counter: number;
}

export interface MigrationBatchInput {
  readonly accounts: readonly OtpParametersInput[];
  readonly batchSize: number;
  readonly batchIndex: number;
  /** int32 : Google Authenticator peut produire une valeur négative (varint sur 10 octets). */
  readonly batchId: number;
}

const WIRE_VARINT = 0;
const WIRE_LENGTH_DELIMITED = 2;
const PAYLOAD_VERSION = 1;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Varint protobuf ; les négatifs sont encodés en complément à deux sur 64 bits. */
function varint(value: bigint): number[] {
  let remaining = BigInt.asUintN(64, value);
  const bytes: number[] = [];
  while (remaining >= 0x80n) {
    bytes.push(Number((remaining & 0x7fn) | 0x80n));
    remaining >>= 7n;
  }
  bytes.push(Number(remaining));
  return bytes;
}

function fieldKey(fieldNumber: number, wireType: number): number[] {
  return varint(BigInt((fieldNumber << 3) | wireType));
}

/** Champ varint ; la valeur par défaut (0) est omise, comme en proto3. */
function varintField(fieldNumber: number, value: number): number[] {
  return value === 0 ? [] : [...fieldKey(fieldNumber, WIRE_VARINT), ...varint(BigInt(value))];
}

function bytesField(fieldNumber: number, bytes: Uint8Array): number[] {
  return [...fieldKey(fieldNumber, WIRE_LENGTH_DELIMITED), ...varint(BigInt(bytes.length)), ...bytes];
}

function stringField(fieldNumber: number, text: string): number[] {
  return text === '' ? [] : bytesField(fieldNumber, new TextEncoder().encode(text));
}

export function encodeOtpParameters(account: OtpParametersInput): Uint8Array {
  return Uint8Array.from([
    ...bytesField(1, account.secret),
    ...stringField(2, account.name),
    ...stringField(3, account.issuer),
    ...varintField(4, ALGORITHM_CODES[account.algorithm]),
    ...varintField(5, DIGIT_COUNT_CODES[account.digits]),
    ...varintField(6, OTP_TYPE_CODES[account.type]),
    ...varintField(7, account.counter),
  ]);
}

export function encodeMigrationPayload(batch: MigrationBatchInput): Uint8Array {
  return Uint8Array.from([
    ...batch.accounts.flatMap((account) => bytesField(1, encodeOtpParameters(account))),
    ...varintField(2, PAYLOAD_VERSION),
    ...varintField(3, batch.batchSize),
    ...varintField(4, batch.batchIndex),
    ...varintField(5, batch.batchId),
  ]);
}

/** URI telle qu'affichée par l'export : base64 standard, puis encodage URL (`+`, `/`, `=`). */
export function toMigrationUri(payload: Uint8Array): string {
  const base64 = Buffer.from(payload).toString('base64');
  return `otpauth-migration://offline?data=${encodeURIComponent(base64)}`;
}

/** Base32 RFC 4648 sans remplissage (format attendu dans les URI otpauth). */
export function toBase32(bytes: Uint8Array): string {
  let buffer = 0;
  let bitCount = 0;
  let output = '';
  for (const byte of bytes) {
    buffer = ((buffer << 8) | byte) & 0xfff;
    bitCount += 8;
    while (bitCount >= 5) {
      output += BASE32_ALPHABET.charAt((buffer >>> (bitCount - 5)) & 31);
      bitCount -= 5;
    }
  }
  if (bitCount > 0) {
    output += BASE32_ALPHABET.charAt((buffer << (5 - bitCount)) & 31);
  }
  return output;
}

export function toOtpauthUri(account: OtpParametersInput, periodSeconds: number): string {
  const label = `${encodeURIComponent(account.issuer)}:${encodeURIComponent(account.name)}`;
  const query = new URLSearchParams({
    secret: toBase32(account.secret),
    issuer: account.issuer,
    algorithm: account.algorithm,
    digits: String(account.digits),
    period: String(periodSeconds),
  });
  return `otpauth://${account.type.toLowerCase()}/${label}?${query.toString()}`;
}
