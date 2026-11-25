/**
 * Limitation des tentatives de déverrouillage (plan initial, § 3 ; ADR-0009). Les 4 premiers échecs n'imposent aucune
 * attente ; le 5e impose 30 s, et chaque échec suivant double le délai, jusqu'à 1 h. La vraie protection reste le
 * coût d'Argon2id ; l'état est conservé dans un stockage durable, pour qu'un redémarrage ne le remette pas à zéro.
 */
import { isRecordWithKeys } from '../../shared/guards.ts';

export const DELAY_FROM_FAILURE = 5;
export const FIRST_DELAY_MS = 30_000;
export const MAX_DELAY_MS = 60 * 60 * 1000;
/** Clés attendues, triées (isRecordWithKeys). */
const THROTTLE_KEYS = ['failures', 'retryAtMs'];

/** Forme stockée, sérialisable en JSON. */
export interface ThrottleState {
  readonly failures: number;
  readonly retryAtMs: number;
}

export const NO_FAILURE: ThrottleState = { failures: 0, retryAtMs: 0 };

/** État stocké. Une valeur illisible vaut « aucun échec » : la limitation n'est qu'une protection d'appoint. */
export function parseThrottle(value: unknown): ThrottleState {
  if (!isRecordWithKeys(value, THROTTLE_KEYS)) {
    return NO_FAILURE;
  }
  const failures = value['failures'];
  const retryAtMs = value['retryAtMs'];
  return isCount(failures) && isCount(retryAtMs) ? { failures, retryAtMs } : NO_FAILURE;
}

/** Instant à partir duquel une tentative est permise. Une horloge qui recule ne peut pas imposer plus d'une heure. */
export function nextAttemptAt(state: ThrottleState, nowMs: number): number {
  return Math.min(state.retryAtMs, nowMs + MAX_DELAY_MS);
}

export function recordFailure(state: ThrottleState, nowMs: number): ThrottleState {
  const failures = state.failures + 1;
  return { failures, retryAtMs: nowMs + delayAfter(failures) };
}

/** Attente imposée après `failures` échecs consécutifs. */
export function delayAfter(failures: number): number {
  if (failures < DELAY_FROM_FAILURE) {
    return 0;
  }
  return Math.min(FIRST_DELAY_MS * 2 ** (failures - DELAY_FROM_FAILURE), MAX_DELAY_MS);
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
