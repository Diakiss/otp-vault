/**
 * Alarme du verrouillage automatique (chrome.alarms, ADR-0010). Une seule alarme, nommée ; la granularité de 30 s
 * de Chrome rend le verrouillage exact à 30 s près (ADR-0001).
 */
import type { LockScheduler } from '../core/vault/ports.ts';

export const LOCK_ALARM = 'verrouillage-auto';

/** Ce que l'adaptateur utilise de chrome.alarms : de quoi le remplacer dans les tests. */
export interface AlarmsLike {
  create(name: string, info: { readonly when: number }): Promise<void>;
  clear(name: string): Promise<boolean>;
}

export function lockScheduler(alarms: AlarmsLike): LockScheduler {
  const scheduler: LockScheduler = {
    schedule: (atMs: number) => alarms.create(LOCK_ALARM, { when: atMs }),
    cancel: async () => {
      await alarms.clear(LOCK_ALARM);
    },
  };
  return scheduler;
}
