/**
 * Verrouillage automatique (plan initial, § 2 ; ADR-0001, ADR-0009) : après une période d'inactivité, ou dès que la
 * session de l'ordinateur est verrouillée. Seules les actions de l'utilisateur repoussent l'échéance, pas le
 * rafraîchissement des codes. Règles pures : le service worker les applique avec chrome.alarms et chrome.idle.
 */
import { err, ok, type Result } from '../../shared/result.ts';

export const DEFAULT_INACTIVITY_MINUTES = 5;
export const MIN_INACTIVITY_MINUTES = 1;
export const MAX_INACTIVITY_MINUTES = 60;
const MS_PER_MINUTE = 60_000;

/** États de chrome.idle. */
export type IdleState = 'active' | 'idle' | 'locked';

export type InactivitySettingError = 'delai-invalide';

/** Délai d'inactivité choisi dans les options : un nombre entier de minutes, de 1 à 60. */
export function checkInactivityMinutes(minutes: number): Result<number, InactivitySettingError> {
  return Number.isInteger(minutes) && minutes >= MIN_INACTIVITY_MINUTES && minutes <= MAX_INACTIVITY_MINUTES
    ? ok(minutes)
    : err('delai-invalide');
}

export function lockDeadline(lastActivityMs: number, inactivityMinutes: number): number {
  return lastActivityMs + inactivityMinutes * MS_PER_MINUTE;
}

/** Verrouillage dû : délai écoulé, ou horloge revenue avant la dernière activité (on verrouille alors par prudence). */
export function isLockDue(lastActivityMs: number, inactivityMinutes: number, nowMs: number): boolean {
  return nowMs < lastActivityMs || nowMs >= lockDeadline(lastActivityMs, inactivityMinutes);
}

/** La session de l'ordinateur verrouillée verrouille le coffre ; une simple inactivité suit le délai choisi. */
export function locksOnIdleState(state: IdleState): boolean {
  return state === 'locked';
}
