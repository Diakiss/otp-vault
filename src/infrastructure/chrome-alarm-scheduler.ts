/**
 * Alarme nommée de chrome.alarms (ADR-0010, ADR-0013) : programmer une échéance remplace la précédente. La
 * granularité de 30 s de Chrome rend l'échéance exacte à 30 s près (ADR-0001).
 */

/** Ce que les adaptateurs utilisent de chrome.alarms : de quoi le remplacer dans les tests. */
export interface AlarmsLike {
  create(name: string, info: { readonly when: number }): Promise<void>;
  clear(name: string): Promise<boolean>;
}

export interface AlarmScheduler {
  schedule(atMs: number): Promise<void>;
  cancel(): Promise<void>;
}

export function alarmScheduler(alarms: AlarmsLike, name: string): AlarmScheduler {
  const scheduler: AlarmScheduler = {
    schedule: (atMs: number) => alarms.create(name, { when: atMs }),
    cancel: async () => {
      await alarms.clear(name);
    },
  };
  return scheduler;
}
