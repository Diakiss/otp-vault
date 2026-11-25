/**
 * Ports de l'effacement du presse-papiers (ADR-0013) : le domaine décide quand effacer, l'infrastructure programme
 * l'alarme et vide le presse-papiers par un document hors écran.
 */

/** Alarme unique de l'effacement (chrome.alarms) : une nouvelle échéance remplace la précédente. */
export interface ClipboardScheduler {
  schedule(atMs: number): Promise<void>;
}

/** Vide le presse-papiers, sans jamais le lire. */
export interface ClipboardCleaner {
  clear(): Promise<void>;
}
