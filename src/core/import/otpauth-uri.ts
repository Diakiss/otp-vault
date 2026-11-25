/**
 * Lien `otpauth://TYPE/LIBELLÉ?secret=…` (format « Key URI » de Google Authenticator), collé ou lu dans un QR
 * (ADR-0008). Un seul compte par lien : les règles d'un compte s'appliquent ensuite, comme pour un export.
 */
import { err, ok, type Result } from '../../shared/result.ts';
import { decodeBase32 } from '../otp/base32.ts';
import { DEFAULT_PERIOD_SECONDS } from '../otp/otp-parameters.ts';
import type { RawAccount } from './import-entry.ts';
import type { ImportError } from './import-error.ts';
import { MAX_LINK_LENGTH, parseQuery, percentDecode } from './uri-query.ts';

export const OTPAUTH_PREFIX = 'otpauth://';
const DEFAULT_ALGORITHM = 'SHA1';
const DEFAULT_DIGITS = 6;
/** Noms d'algorithme du format, en minuscules ASCII. */
const ALGORITHMS: ReadonlyMap<string, string> = new Map([
  ['sha1', 'SHA-1'],
  ['sha256', 'SHA-256'],
  ['sha512', 'SHA-512'],
]);
const KINDS: ReadonlyMap<string, RawAccount['kind']> = new Map([
  ['totp', 'totp'],
  ['hotp', 'hotp'],
]);
const DECIMAL = /^[0-9]{1,6}$/;
const ASCII_UPPERCASE = /[A-Z]/g;
const ASCII_CASE_OFFSET = 0x20;

export function parseOtpauthUri(link: string): Result<RawAccount, ImportError> {
  if (link.length > MAX_LINK_LENGTH) {
    return err('lien-trop-long');
  }
  if (!link.startsWith(OTPAUTH_PREFIX)) {
    return err('lien-non-reconnu');
  }
  const rest = link.slice(OTPAUTH_PREFIX.length);
  const slash = rest.indexOf('/');
  const query = rest.indexOf('?');
  if (slash < 0 || query < slash) {
    return err('lien-non-reconnu');
  }
  const label = percentDecode(rest.slice(slash + 1, query));
  if (!label.ok) {
    return label;
  }
  const parameters = parseQuery(rest.slice(query + 1));
  if (!parameters.ok) {
    return parameters;
  }
  const encodedSecret = parameters.value.get('secret');
  if (encodedSecret === undefined) {
    return err('parametre-absent');
  }
  const secret = decodeBase32(encodedSecret);
  if (!secret.ok) {
    return err('secret-illisible');
  }
  const algorithm = parameters.value.get('algorithm') ?? DEFAULT_ALGORITHM;
  return ok({
    kind: KINDS.get(asciiLowerCase(rest.slice(0, slash))) ?? 'inconnu',
    secret: secret.value,
    name: label.value,
    issuer: parameters.value.get('issuer') ?? '',
    algorithm: ALGORITHMS.get(asciiLowerCase(algorithm)) ?? algorithm,
    digits: decimal(parameters.value.get('digits'), DEFAULT_DIGITS),
    periodSeconds: decimal(parameters.value.get('period'), DEFAULT_PERIOD_SECONDS),
  });
}

/** Nombre décimal d'un paramètre facultatif ; `NaN` s'il est mal formé, ce que les règles du compte refuseront. */
function decimal(text: string | undefined, fallback: number): number {
  if (text === undefined) {
    return fallback;
  }
  return DECIMAL.test(text) ? Number(text) : Number.NaN;
}

/** Minuscules ASCII seulement : `toLowerCase` convertit aussi des lettres hors ASCII (le signe kelvin « K » devient « k »). */
function asciiLowerCase(text: string): string {
  return text.replace(ASCII_UPPERCASE, (letter) => String.fromCharCode(letter.charCodeAt(0) + ASCII_CASE_OFFSET));
}
