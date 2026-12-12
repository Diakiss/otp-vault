/**
 * Format interne des exports « Transférer des comptes » de Google Authenticator (ADR-0008).
 * Schéma reconstruit par la communauté, non documenté par Google :
 *   MigrationPayload { repeated OtpParameters otp_parameters = 1; int32 version = 2;
 *                      int32 batch_size = 3; int32 batch_index = 4; int32 batch_id = 5; }
 *   OtpParameters    { bytes secret = 1; string name = 2; string issuer = 3; Algorithm algorithm = 4;
 *                      DigitCount digits = 5; OtpType type = 6; int64 counter = 7; }
 * Toute anomalie de structure refuse le QR entier ; les règles propres à chaque compte viennent ensuite.
 */
import { err, ok, type Result } from '../../shared/result.ts';
import { DEFAULT_PERIOD_SECONDS } from '../otp/otp-parameters.ts';
import type { RawAccount } from './import-entry.ts';
import type { ImportError } from './import-error.ts';
import { readMessage, type ProtoField } from './protobuf-reader.ts';

/**
 * Versions du format observées dans les exports de Google Authenticator : 1, puis 2 dans les versions récentes de
 * l'application (ADR-0008, constat du 2026-11-27). Une version inconnue reste refusée : elle pourrait changer le
 * sens d'un champ, et l'assistant rappelle alors de garder les comptes sur le téléphone.
 */
export const SUPPORTED_VERSIONS: ReadonlySet<number> = new Set([1, 2]);
export const MAX_ACCOUNTS_PER_PAYLOAD = 100;
export const MAX_BATCH_SIZE = 100;

const PAYLOAD_FIELD = { otpParameters: 1, version: 2, batchSize: 3, batchIndex: 4, batchId: 5 } as const;
const ACCOUNT_FIELD = { secret: 1, name: 2, issuer: 3, algorithm: 4, digits: 5, type: 6, counter: 7 } as const;
const INT32_BITS = 32;
/** Valeurs « non précisées » (0) : celles de Google Authenticator, soit SHA-1, 6 chiffres et TOTP. */
const ALGORITHMS: ReadonlyMap<number, string> = new Map([
  [0, 'SHA-1'],
  [1, 'SHA-1'],
  [2, 'SHA-256'],
  [3, 'SHA-512'],
  [4, 'MD5'],
]);
const DIGITS: ReadonlyMap<number, number> = new Map([
  [0, 6],
  [1, 6],
  [2, 8],
]);
const KINDS: ReadonlyMap<number, RawAccount['kind']> = new Map([
  [0, 'totp'],
  [1, 'hotp'],
  [2, 'totp'],
]);
/** Valeurs d'énumération inconnues : les règles d'un compte les refuseront. */
const UNKNOWN_ALGORITHM = 'inconnu';
const UNKNOWN_DIGITS = 0;
const UTF8 = new TextDecoder('utf-8', { fatal: true });

export interface MigrationBatch {
  readonly size: number;
  readonly index: number;
  readonly id: number;
}

export interface MigrationPayload {
  readonly accounts: readonly RawAccount[];
  readonly batch: MigrationBatch;
}

export function decodeMigrationPayload(bytes: Uint8Array<ArrayBuffer>): Result<MigrationPayload, ImportError> {
  const fields = readMessage(bytes);
  if (!fields.ok) {
    return fields;
  }
  const accounts: RawAccount[] = [];
  // Comme en protobuf, la dernière occurrence d'un champ simple l'emporte ; un champ absent vaut 0.
  const integers = new Map<number, number>();
  for (const field of fields.value) {
    if (field.fieldNumber === PAYLOAD_FIELD.otpParameters) {
      if (field.kind !== 'bytes') {
        return err('champ-mal-type');
      }
      if (accounts.length === MAX_ACCOUNTS_PER_PAYLOAD) {
        return err('trop-de-comptes');
      }
      const account = decodeOtpParameters(field.value);
      if (!account.ok) {
        return account;
      }
      accounts.push(account.value);
    } else if (field.fieldNumber <= PAYLOAD_FIELD.batchId) {
      const value = int32(field);
      if (!value.ok) {
        return value;
      }
      integers.set(field.fieldNumber, value.value);
    }
  }
  const batch: MigrationBatch = {
    size: integers.get(PAYLOAD_FIELD.batchSize) ?? 0,
    index: integers.get(PAYLOAD_FIELD.batchIndex) ?? 0,
    id: integers.get(PAYLOAD_FIELD.batchId) ?? 0,
  };
  if (!SUPPORTED_VERSIONS.has(integers.get(PAYLOAD_FIELD.version) ?? 0)) {
    return err('version-non-prise-en-charge');
  }
  if (batch.size < 1 || batch.size > MAX_BATCH_SIZE || batch.index < 0 || batch.index >= batch.size) {
    return err('lot-invalide');
  }
  return accounts.length === 0 ? err('aucun-compte') : ok({ accounts, batch });
}

function decodeOtpParameters(bytes: Uint8Array<ArrayBuffer>): Result<RawAccount, ImportError> {
  const fields = readMessage(bytes);
  if (!fields.ok) {
    return fields;
  }
  let secret = new Uint8Array(0);
  const texts = new Map<number, string>();
  const integers = new Map<number, number>();
  for (const field of fields.value) {
    switch (field.fieldNumber) {
      case ACCOUNT_FIELD.secret:
        if (field.kind !== 'bytes') {
          return err('champ-mal-type');
        }
        secret = field.value;
        break;
      case ACCOUNT_FIELD.name:
      case ACCOUNT_FIELD.issuer: {
        const text = utf8(field);
        if (!text.ok) {
          return text;
        }
        texts.set(field.fieldNumber, text.value);
        break;
      }
      case ACCOUNT_FIELD.algorithm:
      case ACCOUNT_FIELD.digits:
      case ACCOUNT_FIELD.type:
      case ACCOUNT_FIELD.counter: {
        // Le compteur, propre à HOTP, est vérifié mais inutilisé : la v1 n'importe que des comptes TOTP.
        const value = int32(field);
        if (!value.ok) {
          return value;
        }
        integers.set(field.fieldNumber, value.value);
        break;
      }
      default:
        // Champ inconnu : ignoré, comme le prévoit protobuf.
        break;
    }
  }
  return ok({
    kind: KINDS.get(integers.get(ACCOUNT_FIELD.type) ?? 0) ?? 'inconnu',
    secret,
    name: texts.get(ACCOUNT_FIELD.name) ?? '',
    issuer: texts.get(ACCOUNT_FIELD.issuer) ?? '',
    algorithm: ALGORITHMS.get(integers.get(ACCOUNT_FIELD.algorithm) ?? 0) ?? UNKNOWN_ALGORITHM,
    digits: DIGITS.get(integers.get(ACCOUNT_FIELD.digits) ?? 0) ?? UNKNOWN_DIGITS,
    periodSeconds: DEFAULT_PERIOD_SECONDS,
  });
}

/**
 * Entier de 32 bits signé. Protobuf code un négatif sur 64 bits (10 octets) : Google Authenticator le fait
 * pour l'identifiant de lot, et la conversion garde les 32 bits de poids faible, comme le prévoit le format.
 */
function int32(field: ProtoField): Result<number, ImportError> {
  return field.kind === 'varint' ? ok(Number(BigInt.asIntN(INT32_BITS, field.value))) : err('champ-mal-type');
}

/** Texte UTF-8 strict : une séquence invalide refuse le QR au lieu d'être remplacée en silence. */
function utf8(field: ProtoField): Result<string, ImportError> {
  if (field.kind !== 'bytes') {
    return err('champ-mal-type');
  }
  try {
    return ok(UTF8.decode(field.value));
  } catch {
    return err('texte-illisible');
  }
}
