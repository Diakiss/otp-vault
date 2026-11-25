import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LOCK_ALARM, lockScheduler, type AlarmsLike } from '../../../src/infrastructure/chrome-lock-scheduler.ts';
import {
  activityStore,
  sessionKeyStore,
  settingsRepository,
  STORAGE_KEYS,
  throttleRepository,
  vaultRepository,
  type StorageAreaLike,
} from '../../../src/infrastructure/chrome-storage.ts';
import { systemClock } from '../../../src/infrastructure/system-clock.ts';

/** Zone de stockage factice : comme chrome.storage, une clé absente donne un objet vide, et tout passe par JSON. */
class MemoryStorageArea implements StorageAreaLike {
  readonly items = new Map<string, unknown>();

  get(key: string): Promise<Record<string, unknown>> {
    return Promise.resolve(this.items.has(key) ? { [key]: this.items.get(key) } : {});
  }

  set(items: Record<string, unknown>): Promise<void> {
    for (const [key, value] of Object.entries(items)) {
      this.items.set(key, JSON.parse(JSON.stringify(value)) as unknown);
    }
    return Promise.resolve();
  }

  remove(key: string): Promise<void> {
    this.items.delete(key);
    return Promise.resolve();
  }
}

class FakeAlarms implements AlarmsLike {
  readonly alarms = new Map<string, number>();

  create(name: string, info: { readonly when: number }): Promise<void> {
    this.alarms.set(name, info.when);
    return Promise.resolve();
  }

  clear(name: string): Promise<boolean> {
    return Promise.resolve(this.alarms.delete(name));
  }
}

const STORED_ENVELOPE = {
  format: 'otp-vault',
  version: 1,
  vaultId: '6f0c2a4e-3b1d-4c5e-9f7a-0123456789ab',
  kdf: { algorithm: 'argon2id', memoryKiB: 262_144, iterations: 3, parallelism: 4, salt: 'c2Vs' },
  wrappedDek: { iv: 'aXY=', ciphertext: 'Y2xl' },
  payload: { iv: 'aXY=', ciphertext: 'Y29udGVudQ==' },
} as const;

describe('adaptateurs de chrome.storage', () => {
  it('rangent chaque port sous sa propre clé, sans collision entre eux', async () => {
    const local = new MemoryStorageArea();
    const session = new MemoryStorageArea();
    await vaultRepository(local).save(STORED_ENVELOPE);
    await throttleRepository(local).save({ failures: 2, retryAtMs: 0 });
    await settingsRepository(local).save({ inactivityMinutes: 10 });
    await sessionKeyStore(session).save('Y2xl');
    await activityStore(session).save(1234);
    assert.deepEqual([...local.items.keys()].sort(), [STORAGE_KEYS.settings, STORAGE_KEYS.throttle, STORAGE_KEYS.vault].sort());
    assert.deepEqual([...session.items.keys()].sort(), [STORAGE_KEYS.dataKey, STORAGE_KEYS.lastActivity].sort());
    assert.deepEqual(await vaultRepository(local).load(), STORED_ENVELOPE);
    assert.deepEqual(await throttleRepository(local).load(), { failures: 2, retryAtMs: 0 });
    assert.deepEqual(await settingsRepository(local).load(), { inactivityMinutes: 10 });
    assert.equal(await sessionKeyStore(session).load(), 'Y2xl');
    assert.equal(await activityStore(session).load(), 1234);
  });

  it('lisent `undefined` pour une valeur absente, et effacent la leur sans toucher aux autres', async () => {
    const local = new MemoryStorageArea();
    const session = new MemoryStorageArea();
    assert.equal(await vaultRepository(local).load(), undefined);
    assert.equal(await sessionKeyStore(session).load(), undefined);
    await vaultRepository(local).save(STORED_ENVELOPE);
    await settingsRepository(local).save({ inactivityMinutes: 10 });
    await sessionKeyStore(session).save('Y2xl');
    await activityStore(session).save(1234);
    await vaultRepository(local).remove();
    await sessionKeyStore(session).clear();
    assert.equal(await vaultRepository(local).load(), undefined);
    assert.equal(await sessionKeyStore(session).load(), undefined);
    assert.deepEqual(await settingsRepository(local).load(), { inactivityMinutes: 10 });
    assert.equal(await activityStore(session).load(), 1234);
  });
});

describe('alarme du verrouillage automatique', () => {
  it('programme et annule une seule alarme nommée', async () => {
    const alarms = new FakeAlarms();
    const scheduler = lockScheduler(alarms);
    await scheduler.schedule(1000);
    await scheduler.schedule(2000);
    assert.deepEqual([...alarms.alarms], [[LOCK_ALARM, 2000]]);
    await scheduler.cancel();
    assert.equal(alarms.alarms.size, 0);
  });
});

describe('horloge du système', () => {
  it('donne l\'heure courante en millisecondes', () => {
    const before = Date.now();
    const now = systemClock.now();
    assert.ok(now >= before && now <= Date.now());
  });
});
