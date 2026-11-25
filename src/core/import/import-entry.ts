/**
 * Étape commune aux deux formats d'import (ADR-0008) : un compte lu devient une ligne de l'aperçu, prête à
 * importer ou refusée avec son motif. Les règles d'un compte sont celles du moteur OTP (ADR-0007).
 */
import { createTotpParameters, type TotpParameters } from '../otp/otp-parameters.ts';
import type { AccountRejection } from './import-error.ts';
import { accountLabels } from './label-sanitizer.ts';

/** Compte tel que lu dans un lien, avant toute règle : textes bruts, valeurs converties en types primitifs. */
export interface RawAccount {
  readonly kind: 'totp' | 'hotp' | 'inconnu';
  readonly secret: Uint8Array;
  readonly name: string;
  readonly issuer: string;
  /** Nom WebCrypto (« SHA-1 »), ou nom d'origine s'il n'en a pas (« MD5 »). */
  readonly algorithm: string;
  readonly digits: number;
  readonly periodSeconds: number;
}

export type ImportEntry =
  | { readonly status: 'pret'; readonly issuer: string; readonly account: string; readonly parameters: TotpParameters }
  | { readonly status: 'refuse'; readonly issuer: string; readonly account: string; readonly reason: AccountRejection };

export function toImportEntry(raw: RawAccount): ImportEntry {
  const { issuer, account } = accountLabels(raw.name, raw.issuer);
  if (raw.kind !== 'totp') {
    return { status: 'refuse', issuer, account, reason: raw.kind === 'hotp' ? 'hotp-non-pris-en-charge' : 'type-inconnu' };
  }
  const parameters = createTotpParameters(raw);
  return parameters.ok
    ? { status: 'pret', issuer, account, parameters: parameters.value }
    : { status: 'refuse', issuer, account, reason: parameters.error };
}
