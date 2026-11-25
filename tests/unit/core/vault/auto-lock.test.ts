import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AutoLock, type Lockable } from '../../../../src/core/vault/auto-lock.ts';
import { expectOk } from '../../support/result.ts';
import { FakeClock, FakeLockScheduler, MemoryActivityStore, MemorySettingsRepository } from './fakes.ts';

const MINUTE = 60_000;

/** Coffre factice qui compte ses verrouillages. */
class LockCounter implements Lockable {
  locks = 0;

  lock(): Promise<void> {
    this.locks += 1;
    return Promise.resolve();
  }
}

function autoLockFixture(): {
  readonly autoLock: AutoLock;
  readonly vault: LockCounter;
  readonly scheduler: FakeLockScheduler;
  readonly activity: MemoryActivityStore;
  readonly settings: MemorySettingsRepository;
  readonly clock: FakeClock;
} {
  const vault = new LockCounter();
  const scheduler = new FakeLockScheduler();
  const activity = new MemoryActivityStore();
  const settings = new MemorySettingsRepository();
  const clock = new FakeClock();
  return { autoLock: new AutoLock({ vault, scheduler, activity, settings, clock }), vault, scheduler, activity, settings, clock };
}

describe('AutoLock', () => {
  it('fait repartir l\'échéance de chaque action de l\'utilisateur (5 min par défaut)', async () => {
    const { autoLock, scheduler, activity, clock } = autoLockFixture();
    await autoLock.recordActivity();
    assert.equal(activity.stored, clock.nowMs);
    assert.equal(scheduler.scheduledAt, clock.nowMs + 5 * MINUTE);
  });

  it('suit le délai choisi dans les réglages', async () => {
    const { autoLock, scheduler, settings, clock } = autoLockFixture();
    settings.stored = { inactivityMinutes: 10 };
    await autoLock.recordActivity();
    assert.equal(scheduler.scheduledAt, clock.nowMs + 10 * MINUTE);
  });

  it('reprogramme l\'alarme si l\'échéance n\'est pas atteinte, et verrouille quand elle l\'est', async () => {
    const { autoLock, vault, scheduler, clock } = autoLockFixture();
    await autoLock.recordActivity();
    const deadline = clock.nowMs + 5 * MINUTE;
    clock.advance(5 * MINUTE - 1);
    await autoLock.onAlarm();
    assert.equal(vault.locks, 0);
    assert.equal(scheduler.scheduledAt, deadline);
    clock.advance(1);
    await autoLock.onAlarm();
    assert.equal(vault.locks, 1);
    assert.equal(scheduler.scheduledAt, undefined);
  });

  it('verrouille à l\'alarme si aucune activité n\'est connue, ou si elle est illisible', async () => {
    for (const stored of [undefined, 'hier', -1, 1.5]) {
      const { autoLock, vault, activity } = autoLockFixture();
      activity.stored = stored;
      await autoLock.onAlarm();
      assert.equal(vault.locks, 1, String(stored));
    }
  });

  it('verrouille par prudence si l\'horloge est revenue avant la dernière activité', async () => {
    const { autoLock, vault, clock } = autoLockFixture();
    await autoLock.recordActivity();
    clock.advance(-MINUTE);
    await autoLock.onAlarm();
    assert.equal(vault.locks, 1);
  });

  it('verrouille quand la session de l\'ordinateur se verrouille, pas sur une simple inactivité', async () => {
    const { autoLock, vault } = autoLockFixture();
    await autoLock.onIdleState('idle');
    await autoLock.onIdleState('active');
    assert.equal(vault.locks, 0);
    await autoLock.onIdleState('locked');
    assert.equal(vault.locks, 1);
  });

  it('enregistre des réglages valables et reprogramme aussitôt l\'échéance en cours', async () => {
    const { autoLock, scheduler, settings, clock } = autoLockFixture();
    await autoLock.recordActivity();
    const lastActivity = clock.nowMs;
    clock.advance(MINUTE);
    assert.deepEqual(expectOk(await autoLock.updateSettings({ inactivityMinutes: 30 })), { inactivityMinutes: 30 });
    assert.deepEqual(settings.stored, { inactivityMinutes: 30 });
    assert.equal(scheduler.scheduledAt, lastActivity + 30 * MINUTE);
    assert.deepEqual(await autoLock.settings(), { inactivityMinutes: 30 });
  });

  it('ne programme rien en changeant les réglages si aucune activité lisible n\'est connue', async () => {
    for (const stored of [undefined, 'hier', -1, 1.5]) {
      const { autoLock, scheduler, activity } = autoLockFixture();
      activity.stored = stored;
      expectOk(await autoLock.updateSettings({ inactivityMinutes: 30 }));
      assert.equal(scheduler.scheduledAt, undefined, String(stored));
    }
  });

  it('refuse des réglages hors limites sans rien enregistrer', async () => {
    const { autoLock, settings } = autoLockFixture();
    assert.deepEqual(await autoLock.updateSettings({ inactivityMinutes: 0 }), { ok: false, error: 'delai-invalide' });
    assert.equal(settings.stored, undefined);
    assert.deepEqual(await autoLock.settings(), { inactivityMinutes: 5 });
  });
});
