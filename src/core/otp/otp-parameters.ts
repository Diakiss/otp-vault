/**
 * Paramètres de calcul d'un code et règles qu'ils respectent (ADR-0007).
 * Tout ce qui entre dans le coffre passe par `createTotpParameters` : export Google Authenticator
 * et liens otpauth:// (phase 3), relecture du coffre (phase 4).
 */
import type { Brand } from '../../shared/brand.ts';
import { err, ok, type Result } from '../../shared/result.ts';

/** Fonctions de hachage que HMAC accepte dans WebCrypto. MD5, prévu par le format de Google, n'en fait pas partie. */
export const OTP_ALGORITHMS = ['SHA-1', 'SHA-256', 'SHA-512'] as const;
export type OtpAlgorithm = (typeof OTP_ALGORITHMS)[number];

/** Longueurs de code de Google Authenticator. */
export const OTP_DIGITS = [6, 8] as const;
export type OtpDigits = (typeof OTP_DIGITS)[number];

export const MAX_SECRET_BYTES = 128;
/** L'export de Google Authenticator ne contient pas la période : ses comptes utilisent toujours 30 s. */
export const DEFAULT_PERIOD_SECONDS = 30;
export const MAX_PERIOD_SECONDS = 300;

/**
 * Ce qu'exige HOTP (RFC 4226). Type structurel, réservé au calcul : les paramètres d'un compte,
 * validés, sont des `TotpParameters`.
 */
export interface HotpParameters {
  readonly secret: Uint8Array<ArrayBuffer>;
  readonly algorithm: OtpAlgorithm;
  readonly digits: OtpDigits;
}

/** Paramètres validés, que seul `createTotpParameters` produit. Leur secret ne doit pas être modifié. */
export type TotpParameters = Brand<HotpParameters & { readonly periodSeconds: number }, 'TotpParameters'>;

/** Valeurs à valider, déjà converties en types primitifs ; l'algorithme porte son nom WebCrypto (« SHA-1 »). */
export interface TotpParametersInput {
  readonly secret: Uint8Array;
  readonly algorithm: string;
  readonly digits: number;
  readonly periodSeconds: number;
}

export type TotpParametersError =
  | 'secret-vide'
  | 'secret-trop-long'
  | 'algorithme-non-pris-en-charge'
  | 'chiffres-non-pris-en-charge'
  | 'periode-invalide';

/** Valide des paramètres venus d'une source non fiable. Ne lève jamais d'exception. */
export function createTotpParameters(input: TotpParametersInput): Result<TotpParameters, TotpParametersError> {
  const { secret, algorithm, digits, periodSeconds } = input;
  if (secret.length === 0) {
    return err('secret-vide');
  }
  if (secret.length > MAX_SECRET_BYTES) {
    return err('secret-trop-long');
  }
  if (!isOtpAlgorithm(algorithm)) {
    return err('algorithme-non-pris-en-charge');
  }
  if (!isOtpDigits(digits)) {
    return err('chiffres-non-pris-en-charge');
  }
  if (!isValidPeriod(periodSeconds)) {
    return err('periode-invalide');
  }
  // Copie privée : effacer ou réutiliser le tampon de l'appelant ne touche pas aux paramètres validés.
  // `Uint8Array.from` copie toujours, même depuis un Buffer de Node, dont la méthode `slice` ne copie pas.
  const parameters = { secret: Uint8Array.from(secret), algorithm, digits, periodSeconds };
  return ok(parameters as TotpParameters);
}

/** Période acceptée : un nombre entier de secondes, de 1 à `MAX_PERIOD_SECONDS`. */
export function isValidPeriod(seconds: number): boolean {
  return Number.isInteger(seconds) && seconds >= 1 && seconds <= MAX_PERIOD_SECONDS;
}

function isOtpAlgorithm(value: string): value is OtpAlgorithm {
  return OTP_ALGORITHMS.some((algorithm) => algorithm === value);
}

function isOtpDigits(value: number): value is OtpDigits {
  return OTP_DIGITS.some((digits) => digits === value);
}
