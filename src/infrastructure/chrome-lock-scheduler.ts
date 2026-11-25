/**
 * Alarme du verrouillage automatique (chrome.alarms, ADR-0010). Une seule alarme, nommée ; la granularité de 30 s
 * de Chrome rend le verrouillage exact à 30 s près (ADR-0001).
 */
import type { LockScheduler } from '../core/vault/ports.ts';
import { alarmScheduler, type AlarmsLike } from './chrome-alarm-scheduler.ts';

export type { AlarmsLike } from './chrome-alarm-scheduler.ts';

export const LOCK_ALARM = 'verrouillage-auto';

export function lockScheduler(alarms: AlarmsLike): LockScheduler {
  return alarmScheduler(alarms, LOCK_ALARM);
}
