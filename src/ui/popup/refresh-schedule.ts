/** Échéances des codes affichés (ADR-0011) : compte à rebours et prochaine actualisation. */
import type { AccountCode } from '../../messaging/protocol.ts';
import { secondsUntil } from '../components/time.ts';

type CodeWindow = Pick<AccountCode, 'validFromMs' | 'expiresAtMs'>;

/** En dessous, le code est signalé : mieux vaut attendre le suivant que d'en saisir un sur le point d'expirer. */
export const EXPIRING_SOON_SECONDS = 5;
/** Marge après l'échéance : le service worker calcule alors à coup sûr la fenêtre suivante. */
export const REFRESH_MARGIN_MS = 100;
/** Délai minimal entre deux actualisations, si les codes reçus étaient déjà échus. */
export const MIN_REFRESH_DELAY_MS = 250;

export function remainingSeconds(code: CodeWindow, nowMs: number): number {
  return secondsUntil(code.expiresAtMs, nowMs);
}

/** Part restante de la fenêtre, de 1 au début à 0 à l'échéance. */
export function remainingFraction(code: CodeWindow, nowMs: number): number {
  const duration = code.expiresAtMs - code.validFromMs;
  if (duration <= 0) {
    return 0;
  }
  return Math.min(1, Math.max(0, (code.expiresAtMs - nowMs) / duration));
}

export function isExpiringSoon(code: CodeWindow, nowMs: number): boolean {
  return remainingSeconds(code, nowMs) <= EXPIRING_SOON_SECONDS;
}

/** Délai avant d'actualiser la liste : juste après la première échéance ; `undefined` sans aucun code. */
export function refreshDelay(codes: readonly CodeWindow[], nowMs: number): number | undefined {
  if (codes.length === 0) {
    return undefined;
  }
  const firstExpiry = codes.reduce((earliest, code) => Math.min(earliest, code.expiresAtMs), Number.POSITIVE_INFINITY);
  return Math.max(MIN_REFRESH_DELAY_MS, firstExpiry - nowMs + REFRESH_MARGIN_MS);
}
