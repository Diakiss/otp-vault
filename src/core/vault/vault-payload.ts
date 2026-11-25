/**
 * Contenu déchiffré du coffre (plan initial, § 3 ; ADR-0009) : `{ revision, accounts[] }`, secrets et libellés
 * compris. Il est relu à chaque usage, et chaque compte repasse les règles des phases 2 et 3, même authentifié.
 */
import { decodeBase64, encodeBase64 } from '../../shared/base64.ts';
import { wipe } from '../../shared/bytes.ts';
import { isRecordWithKeys, isUnknownArray } from '../../shared/guards.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { sanitizeLabel } from '../import/label-sanitizer.ts';
import type { RandomSource } from '../crypto/random.ts';
import { createTotpParameters, type TotpParameters } from '../otp/otp-parameters.ts';

export const PAYLOAD_VERSION = 1;
export const MAX_ACCOUNTS = 1000;
const ACCOUNT_ID = /^[0-9a-f]{32}$/;
const ACCOUNT_ID_BYTES = 16;
/** Clés attendues, triées (isRecordWithKeys). */
const PAYLOAD_KEYS = ['accounts', 'revision', 'version'];
const ACCOUNT_KEYS = ['account', 'algorithm', 'digits', 'id', 'issuer', 'periodSeconds', 'secret'];
const UTF8 = new TextDecoder('utf-8', { fatal: true });

export interface VaultAccount {
  /** 32 chiffres hexadécimaux aléatoires. */
  readonly id: string;
  readonly issuer: string;
  readonly account: string;
  readonly parameters: TotpParameters;
}

export interface VaultPayload {
  /** Augmente de 1 à chaque modification du contenu. */
  readonly revision: number;
  readonly accounts: readonly VaultAccount[];
}

export const EMPTY_PAYLOAD: VaultPayload = { revision: 0, accounts: [] };

export type PayloadError = 'coffre-corrompu';

/**
 * Identifiant aléatoire de 128 bits, distinct de ceux déjà pris. Une collision est astronomiquement improbable, mais
 * elle rendrait le coffre illisible (identifiants en double refusés) : on la rend impossible.
 */
export function newAccountId(random: RandomSource, taken: ReadonlySet<string>): string {
  for (;;) {
    const id = Array.from(random.bytes(ACCOUNT_ID_BYTES), (byte) => byte.toString(16).padStart(2, '0')).join('');
    if (!taken.has(id)) {
      return id;
    }
  }
}

export function encodePayload(payload: VaultPayload): Uint8Array<ArrayBuffer> {
  const document = {
    version: PAYLOAD_VERSION,
    revision: payload.revision,
    accounts: payload.accounts.map(({ id, issuer, account, parameters }) => ({
      id,
      issuer,
      account,
      secret: encodeBase64(parameters.secret),
      algorithm: parameters.algorithm,
      digits: parameters.digits,
      periodSeconds: parameters.periodSeconds,
    })),
  };
  return new TextEncoder().encode(JSON.stringify(document));
}

export function decodePayload(bytes: Uint8Array): Result<VaultPayload, PayloadError> {
  const document = parseJson(bytes);
  if (!isRecordWithKeys(document, PAYLOAD_KEYS) || document['version'] !== PAYLOAD_VERSION) {
    return err('coffre-corrompu');
  }
  const revision = document['revision'];
  const items = document['accounts'];
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0 || !isUnknownArray(items) || items.length > MAX_ACCOUNTS) {
    return err('coffre-corrompu');
  }
  const accounts: VaultAccount[] = [];
  const ids = new Set<string>();
  for (const item of items) {
    const account = decodeAccount(item);
    if (account === undefined || ids.has(account.id)) {
      return err('coffre-corrompu');
    }
    ids.add(account.id);
    accounts.push(account);
  }
  return ok({ revision, accounts });
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(UTF8.decode(bytes)) as unknown;
  } catch {
    // UTF-8 ou JSON invalide : le contenu est refusé par l'appelant.
    return undefined;
  }
}

function decodeAccount(value: unknown): VaultAccount | undefined {
  if (!isRecordWithKeys(value, ACCOUNT_KEYS)) {
    return undefined;
  }
  const { id, issuer, account, secret, algorithm, digits, periodSeconds } = {
    id: value['id'],
    issuer: value['issuer'],
    account: value['account'],
    secret: value['secret'],
    algorithm: value['algorithm'],
    digits: value['digits'],
    periodSeconds: value['periodSeconds'],
  };
  if (
    typeof id !== 'string' ||
    !ACCOUNT_ID.test(id) ||
    typeof issuer !== 'string' ||
    typeof account !== 'string' ||
    typeof secret !== 'string' ||
    typeof algorithm !== 'string' ||
    typeof digits !== 'number' ||
    typeof periodSeconds !== 'number'
  ) {
    return undefined;
  }
  const secretBytes = decodeBase64(secret);
  if (!secretBytes.ok) {
    return undefined;
  }
  const parameters = createTotpParameters({ secret: secretBytes.value, algorithm, digits, periodSeconds });
  // createTotpParameters garde sa propre copie du secret.
  wipe(secretBytes.value);
  return parameters.ok ? { id, issuer: sanitizeLabel(issuer), account: sanitizeLabel(account), parameters: parameters.value } : undefined;
}
