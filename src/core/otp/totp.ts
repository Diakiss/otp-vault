/**
 * TOTP (RFC 6238) : HOTP appliqué au nombre de périodes écoulées depuis l'époque Unix (T0 = 0).
 * L'instant est toujours un paramètre : le domaine ne lit jamais l'horloge (ADR-0007).
 */
import { generateHotp } from './hotp.ts';
import { isValidPeriod, type TotpParameters } from './otp-parameters.ts';

const MS_PER_SECOND = 1000;
/** Plus grand instant qu'un objet Date sait représenter : 8,64 × 10¹⁵ ms après l'époque Unix (an 275 760). */
export const MAX_INSTANT_MS = 8_640_000_000_000_000;

/** Validité d'un code, en millisecondes depuis l'époque Unix ; l'instant `expiresAtMs` en est exclu. */
export interface Validity {
  readonly validFromMs: number;
  readonly expiresAtMs: number;
}

/** Fenêtre de temps et valeur du compteur HOTP qui lui correspond. */
export interface TotpWindow extends Validity {
  readonly counter: bigint;
}

/** Ce que l'interface reçoit pour un compte : le code et son échéance (ADR-0001). */
export interface TotpCode extends Validity {
  readonly code: string;
}

/**
 * Fenêtre qui contient `nowMs`. Calcul en entiers exacts (BigInt) : aucun arrondi ne peut faire
 * basculer un instant dans la fenêtre voisine.
 */
export function totpWindow(periodSeconds: number, nowMs: number): TotpWindow {
  if (!isValidPeriod(periodSeconds)) {
    throw new RangeError(`Période TOTP invalide : ${periodSeconds}`);
  }
  if (!Number.isInteger(nowMs) || nowMs < 0 || nowMs > MAX_INSTANT_MS) {
    throw new RangeError(`Instant invalide : ${nowMs}`);
  }
  const periodMs = BigInt(periodSeconds * MS_PER_SECOND);
  const counter = BigInt(nowMs) / periodMs;
  const validFromMs = counter * periodMs;
  return { counter, validFromMs: Number(validFromMs), expiresAtMs: Number(validFromMs + periodMs) };
}

/** Code valable à l'instant `nowMs`, avec les bornes de sa fenêtre. */
export async function generateTotp(parameters: TotpParameters, nowMs: number): Promise<TotpCode> {
  const { counter, validFromMs, expiresAtMs } = totpWindow(parameters.periodSeconds, nowMs);
  return { code: await generateHotp(parameters, counter), validFromMs, expiresAtMs };
}
