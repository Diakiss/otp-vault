/**
 * Effacement du presse-papiers après une copie (plan initial, § 1, menace T4 ; ADR-0013). La popup signale chaque
 * copie, sans jamais transmettre le code. Trente secondes plus tard, le presse-papiers est vidé si l'option est
 * toujours active ; une nouvelle copie repousse l'échéance. Copier ne repousse pas le verrouillage (ADR-0011).
 */
import type { Clock, SettingsRepository } from '../vault/ports.ts';
import { clearsClipboard, parseSettings } from '../vault/settings.ts';
import type { ClipboardCleaner, ClipboardScheduler } from './ports.ts';

/** Un code TOTP vaut 30 s : au-delà, le garder dans le presse-papiers n'apporte plus rien. */
export const CLIPBOARD_CLEAR_DELAY_MS = 30_000;

export interface ClipboardGuardDependencies {
  readonly scheduler: ClipboardScheduler;
  readonly cleaner: ClipboardCleaner;
  readonly settings: SettingsRepository;
  readonly clock: Clock;
}

export class ClipboardGuard {
  readonly #deps: ClipboardGuardDependencies;

  constructor(dependencies: ClipboardGuardDependencies) {
    this.#deps = dependencies;
  }

  /** Un code vient d'être copié : l'effacement est programmé, sauf si l'option est désactivée. */
  async onCopied(): Promise<void> {
    if (await this.#enabled()) {
      await this.#deps.scheduler.schedule(this.#deps.clock.now() + CLIPBOARD_CLEAR_DELAY_MS);
    }
  }

  /** Échéance : le presse-papiers est vidé, si l'option n'a pas été désactivée entre-temps. */
  async onAlarm(): Promise<void> {
    if (await this.#enabled()) {
      await this.#deps.cleaner.clear();
    }
  }

  async #enabled(): Promise<boolean> {
    return clearsClipboard(parseSettings(await this.#deps.settings.load()));
  }
}
