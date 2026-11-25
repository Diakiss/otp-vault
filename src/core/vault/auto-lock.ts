/**
 * Verrouillage automatique (plan initial, § 2 ; ADR-0010) : à l'échéance d'inactivité, ou dès que la session de
 * l'ordinateur se verrouille. Seules les actions de l'utilisateur repoussent l'échéance. Le service worker relaie
 * les événements de chrome.alarms et de chrome.idle ; tout l'état vit dans les ports, aucun dans des variables.
 */
import type { Result } from '../../shared/result.ts';
import { isLockDue, lockDeadline, locksOnIdleState, type IdleState } from './lock-policy.ts';
import type { ActivityStore, Clock, LockScheduler, SettingsRepository } from './ports.ts';
import { checkSettings, parseSettings, type SettingsError, type VaultSettings } from './settings.ts';

/** Ce que le verrouillage automatique attend du coffre. */
export interface Lockable {
  lock(): Promise<void>;
}

export interface AutoLockDependencies {
  readonly vault: Lockable;
  readonly scheduler: LockScheduler;
  readonly activity: ActivityStore;
  readonly settings: SettingsRepository;
  readonly clock: Clock;
}

export class AutoLock {
  readonly #deps: AutoLockDependencies;

  constructor(dependencies: AutoLockDependencies) {
    this.#deps = dependencies;
  }

  /** Action de l'utilisateur : l'échéance repart de maintenant. */
  async recordActivity(): Promise<void> {
    const now = this.#deps.clock.now();
    await this.#deps.activity.save(now);
    const { inactivityMinutes } = await this.settings();
    await this.#deps.scheduler.schedule(lockDeadline(now, inactivityMinutes));
  }

  /** Alarme déclenchée : verrouille si l'échéance est passée, sinon reprogramme l'alarme. */
  async onAlarm(): Promise<void> {
    const lastActivity = await this.#lastActivity();
    const { inactivityMinutes } = await this.settings();
    if (lastActivity === undefined || isLockDue(lastActivity, inactivityMinutes, this.#deps.clock.now())) {
      await this.lockNow();
      return;
    }
    await this.#deps.scheduler.schedule(lockDeadline(lastActivity, inactivityMinutes));
  }

  async onIdleState(state: IdleState): Promise<void> {
    if (locksOnIdleState(state)) {
      await this.lockNow();
    }
  }

  /** Verrouille le coffre et annule l'alarme : il n'y a plus rien à surveiller. */
  async lockNow(): Promise<void> {
    await this.#deps.vault.lock();
    await this.#deps.scheduler.cancel();
  }

  async settings(): Promise<VaultSettings> {
    return parseSettings(await this.#deps.settings.load());
  }

  /** Enregistre de nouveaux réglages ; l'échéance en cours suit aussitôt le nouveau délai. */
  async updateSettings(settings: VaultSettings): Promise<Result<VaultSettings, SettingsError>> {
    const checked = checkSettings(settings);
    if (!checked.ok) {
      return checked;
    }
    await this.#deps.settings.save(checked.value);
    const lastActivity = await this.#lastActivity();
    if (lastActivity !== undefined) {
      await this.#deps.scheduler.schedule(lockDeadline(lastActivity, checked.value.inactivityMinutes));
    }
    return checked;
  }

  async #lastActivity(): Promise<number | undefined> {
    const stored = await this.#deps.activity.load();
    return typeof stored === 'number' && Number.isSafeInteger(stored) && stored >= 0 ? stored : undefined;
  }
}
