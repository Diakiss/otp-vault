/**
 * Versions en mémoire des ports du coffre, pour les tests. Elles imitent chrome.storage : chaque valeur écrite passe
 * par JSON, comme dans le navigateur.
 */
import { createHash } from 'node:crypto';
import type { KeyDerivation } from '../../../../src/core/crypto/kdf.ts';
import type { RandomSource } from '../../../../src/core/crypto/random.ts';
import type { StoredEnvelope } from '../../../../src/core/crypto/vault-envelope.ts';
import type {
  ActivityStore,
  Clock,
  LockScheduler,
  SessionKeyStore,
  SettingsRepository,
  ThrottleRepository,
  VaultRepository,
} from '../../../../src/core/vault/ports.ts';
import type { VaultSettings } from '../../../../src/core/vault/settings.ts';
import type { ThrottleState } from '../../../../src/core/vault/unlock-throttle.ts';
import { VaultService, type VaultDependencies } from '../../../../src/core/vault/vault-service.ts';

function throughJson(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value)) as unknown;
}

export class MemoryVaultRepository implements VaultRepository {
  stored: unknown = undefined;
  saves = 0;

  load(): Promise<unknown> {
    return Promise.resolve(this.stored);
  }

  save(envelope: StoredEnvelope): Promise<void> {
    this.stored = throughJson(envelope);
    this.saves += 1;
    return Promise.resolve();
  }

  remove(): Promise<void> {
    this.stored = undefined;
    return Promise.resolve();
  }
}

export class MemorySessionKeyStore implements SessionKeyStore {
  stored: unknown = undefined;

  load(): Promise<unknown> {
    return Promise.resolve(this.stored);
  }

  save(encodedKey: string): Promise<void> {
    this.stored = encodedKey;
    return Promise.resolve();
  }

  clear(): Promise<void> {
    this.stored = undefined;
    return Promise.resolve();
  }
}

export class MemoryThrottleRepository implements ThrottleRepository {
  stored: unknown = undefined;

  load(): Promise<unknown> {
    return Promise.resolve(this.stored);
  }

  save(state: ThrottleState): Promise<void> {
    this.stored = throughJson(state);
    return Promise.resolve();
  }
}

export class MemoryActivityStore implements ActivityStore {
  stored: unknown = undefined;

  load(): Promise<unknown> {
    return Promise.resolve(this.stored);
  }

  save(atMs: number): Promise<void> {
    this.stored = atMs;
    return Promise.resolve();
  }
}

export class MemorySettingsRepository implements SettingsRepository {
  stored: unknown = undefined;

  load(): Promise<unknown> {
    return Promise.resolve(this.stored);
  }

  save(settings: VaultSettings): Promise<void> {
    this.stored = throughJson(settings);
    return Promise.resolve();
  }
}

/** Alarme factice : retient l'échéance programmée, `undefined` quand il n'y en a aucune. */
export class FakeLockScheduler implements LockScheduler {
  scheduledAt: number | undefined = undefined;

  schedule(atMs: number): Promise<void> {
    this.scheduledAt = atMs;
    return Promise.resolve();
  }

  cancel(): Promise<void> {
    this.scheduledAt = undefined;
    return Promise.resolve();
  }
}

export class FakeClock implements Clock {
  nowMs = Date.UTC(2026, 10, 25, 12);

  now(): number {
    return this.nowMs;
  }

  advance(ms: number): void {
    this.nowMs += ms;
  }
}

/** Aléa déterministe (SHA-256 d'un compteur) : tests reproductibles, sans jamais répéter un IV, un sel ou une clé. */
export function counterRandom(): RandomSource {
  let counter = 0;
  return {
    bytes(length) {
      const output = new Uint8Array(length);
      for (let offset = 0; offset < length; offset += 32) {
        counter += 1;
        const block = createHash('sha256').update(`aleatoire-${counter}`).digest();
        output.set(block.subarray(0, Math.min(32, length - offset)), offset);
      }
      return output;
    },
  };
}

/** Dérivation rapide, de même interface qu'Argon2id mais sans son coût. Réservée aux tests du service. */
export const fastKdf: KeyDerivation = {
  derive(passphrase, salt, parameters) {
    const digest = createHash('sha256')
      .update(passphrase)
      .update(salt)
      .update(`${parameters.memoryKiB}/${parameters.iterations}/${parameters.parallelism}`)
      .digest();
    return Promise.resolve(Uint8Array.from(digest));
  },
};

export interface VaultFixture {
  readonly service: VaultService;
  readonly dependencies: VaultDependencies;
  readonly vaults: MemoryVaultRepository;
  readonly session: MemorySessionKeyStore;
  readonly throttle: MemoryThrottleRepository;
  readonly clock: FakeClock;
}

/** Coffre neuf sur des ports en mémoire ; `overrides` remplace des dépendances (dérivation, paramètres…). */
export function vaultFixture(overrides: Partial<VaultDependencies> = {}): VaultFixture {
  const vaults = new MemoryVaultRepository();
  const session = new MemorySessionKeyStore();
  const throttle = new MemoryThrottleRepository();
  const clock = new FakeClock();
  const dependencies: VaultDependencies = { vaults, session, throttle, clock, kdf: fastKdf, random: counterRandom(), ...overrides };
  return { service: new VaultService(dependencies), dependencies, vaults, session, throttle, clock };
}
