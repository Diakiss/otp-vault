/**
 * Validation des messages reçus par le service worker (plan initial, § 4 ; ADR-0010) : forme exacte et longueurs
 * bornées. Tout écart donne `message-invalide`, jamais une exception. Le contenu des comptes importés repasse
 * ensuite les règles du domaine (account-dto.ts).
 */
import { hasSettingsShape } from '../core/vault/settings.ts';
import { MAX_ACCOUNTS } from '../core/vault/vault-payload.ts';
import { isRecordWithKeys, isUnknownArray } from '../shared/guards.ts';
import { err, ok, type Result } from '../shared/result.ts';
import type { ImportedAccountDto, VaultRequest, VaultSettings } from './protocol.ts';

/** Bornes larges, qui écartent seulement les messages démesurés : les règles du domaine restent les vraies. */
const MAX_PASSPHRASE_CHARS = 4096;
const MAX_LABEL_CHARS = 1024;
const MAX_SECRET_CHARS = 256;
const MAX_ALGORITHM_CHARS = 16;
const ACCOUNT_ID = /^[0-9a-f]{32}$/;
/** Clés attendues, triées (isRecordWithKeys). */
const DTO_KEYS = ['account', 'algorithm', 'digits', 'issuer', 'periodSeconds', 'secret'];

export function parseRequest(value: unknown): Result<VaultRequest, 'message-invalide'> {
  const request = toRequest(value);
  return request === undefined ? err('message-invalide') : ok(request);
}

function toRequest(value: unknown): VaultRequest | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const kind: unknown = Reflect.get(value, 'kind');
  switch (kind) {
    case 'vault/status':
    case 'vault/lock':
    case 'vault/erase':
    case 'settings/get':
    case 'clipboard/copied':
      return isRecordWithKeys(value, ['kind']) ? { kind } : undefined;
    case 'codes/list': {
      const trigger = isRecordWithKeys(value, ['kind', 'trigger']) ? value['trigger'] : undefined;
      return trigger === 'user' || trigger === 'tick' ? { kind, trigger } : undefined;
    }
    case 'vault/create':
    case 'vault/unlock': {
      const passphrase = isRecordWithKeys(value, ['kind', 'passphrase']) ? value['passphrase'] : undefined;
      return isBoundedString(passphrase, MAX_PASSPHRASE_CHARS) ? { kind, passphrase } : undefined;
    }
    case 'vault/change-passphrase': {
      if (!isRecordWithKeys(value, ['current', 'kind', 'next'])) {
        return undefined;
      }
      const current = value['current'];
      const next = value['next'];
      return isBoundedString(current, MAX_PASSPHRASE_CHARS) && isBoundedString(next, MAX_PASSPHRASE_CHARS) ? { kind, current, next } : undefined;
    }
    case 'accounts/import':
      return toImportRequest(value);
    case 'accounts/delete': {
      const id = isRecordWithKeys(value, ['id', 'kind']) ? value['id'] : undefined;
      return typeof id === 'string' && ACCOUNT_ID.test(id) ? { kind, id } : undefined;
    }
    case 'settings/update': {
      const settings = toSettings(isRecordWithKeys(value, ['kind', 'settings']) ? value['settings'] : undefined);
      return settings === undefined ? undefined : { kind, settings };
    }
    default:
      return undefined;
  }
}

/**
 * Réglages envoyés par la page d'options (ADR-0011, ADR-0013) : le délai, et facultativement le masquage des codes
 * et l'effacement du presse-papiers. Les bornes du délai sont vérifiées ensuite par le domaine.
 */
function toSettings(value: unknown): VaultSettings | undefined {
  if (!hasSettingsShape(value)) {
    return undefined;
  }
  const minutes = value['inactivityMinutes'];
  const hideCodes = value['hideCodes'];
  const clearClipboard = value['clearClipboard'];
  const flagsValid = isOptionalBoolean(hideCodes) && isOptionalBoolean(clearClipboard);
  if (typeof minutes !== 'number' || !flagsValid) {
    return undefined;
  }
  return {
    inactivityMinutes: minutes,
    ...(hideCodes === undefined ? {} : { hideCodes }),
    ...(clearClipboard === undefined ? {} : { clearClipboard }),
  };
}

function isOptionalBoolean(value: unknown): value is boolean | undefined {
  return value === undefined || typeof value === 'boolean';
}

function toImportRequest(value: object): VaultRequest | undefined {
  const items = isRecordWithKeys(value, ['accounts', 'kind']) ? value['accounts'] : undefined;
  if (!isUnknownArray(items) || items.length === 0 || items.length > MAX_ACCOUNTS) {
    return undefined;
  }
  const accounts = items.map(toAccountDto);
  return accounts.every((account): account is ImportedAccountDto => account !== undefined) ? { kind: 'accounts/import', accounts } : undefined;
}

function toAccountDto(value: unknown): ImportedAccountDto | undefined {
  if (!isRecordWithKeys(value, DTO_KEYS)) {
    return undefined;
  }
  const issuer = value['issuer'];
  const account = value['account'];
  const secret = value['secret'];
  const algorithm = value['algorithm'];
  const digits = value['digits'];
  const periodSeconds = value['periodSeconds'];
  const valid =
    isBoundedString(issuer, MAX_LABEL_CHARS) &&
    isBoundedString(account, MAX_LABEL_CHARS) &&
    isBoundedString(secret, MAX_SECRET_CHARS) &&
    isBoundedString(algorithm, MAX_ALGORITHM_CHARS) &&
    typeof digits === 'number' &&
    typeof periodSeconds === 'number';
  return valid ? { issuer, account, secret, algorithm, digits, periodSeconds } : undefined;
}

function isBoundedString(value: unknown, maxChars: number): value is string {
  return typeof value === 'string' && value.length <= maxChars;
}
