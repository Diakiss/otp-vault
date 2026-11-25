import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CLIPBOARD_CLEAR_DELAY_MS, ClipboardGuard } from '../../../../src/core/clipboard/clipboard-guard.ts';
import type { ClipboardCleaner, ClipboardScheduler } from '../../../../src/core/clipboard/ports.ts';
import { FakeClock, MemorySettingsRepository } from '../vault/fakes.ts';

class FakeScheduler implements ClipboardScheduler {
  scheduledAt: number | undefined = undefined;

  schedule(atMs: number): Promise<void> {
    this.scheduledAt = atMs;
    return Promise.resolve();
  }
}

class CountingCleaner implements ClipboardCleaner {
  clears = 0;

  clear(): Promise<void> {
    this.clears += 1;
    return Promise.resolve();
  }
}

function guardFixture(stored?: unknown): {
  readonly guard: ClipboardGuard;
  readonly scheduler: FakeScheduler;
  readonly cleaner: CountingCleaner;
  readonly settings: MemorySettingsRepository;
  readonly clock: FakeClock;
} {
  const scheduler = new FakeScheduler();
  const cleaner = new CountingCleaner();
  const settings = new MemorySettingsRepository();
  settings.stored = stored;
  const clock = new FakeClock();
  return { guard: new ClipboardGuard({ scheduler, cleaner, settings, clock }), scheduler, cleaner, settings, clock };
}

describe('ClipboardGuard', () => {
  it('programme l\'effacement 30 s après une copie, par défaut', async () => {
    const { guard, scheduler, clock } = guardFixture();
    assert.equal(CLIPBOARD_CLEAR_DELAY_MS, 30_000);
    await guard.onCopied();
    assert.equal(scheduler.scheduledAt, clock.nowMs + 30_000);
  });

  it('repousse l\'échéance à chaque nouvelle copie', async () => {
    const { guard, scheduler, clock } = guardFixture();
    await guard.onCopied();
    clock.advance(10_000);
    await guard.onCopied();
    assert.equal(scheduler.scheduledAt, clock.nowMs + 30_000);
  });

  it('vide le presse-papiers à l\'échéance', async () => {
    const { guard, cleaner } = guardFixture({ inactivityMinutes: 5, clearClipboard: true });
    await guard.onAlarm();
    assert.equal(cleaner.clears, 1);
  });

  it('ne programme ni n\'efface rien quand l\'option est désactivée, même après coup', async () => {
    const { guard, scheduler, cleaner, settings } = guardFixture({ inactivityMinutes: 5, clearClipboard: false });
    await guard.onCopied();
    assert.equal(scheduler.scheduledAt, undefined);
    settings.stored = { inactivityMinutes: 5 };
    await guard.onCopied();
    settings.stored = { inactivityMinutes: 5, clearClipboard: false };
    await guard.onAlarm();
    assert.equal(cleaner.clears, 0);
  });

  it('efface par prudence quand les réglages sont illisibles', async () => {
    const { guard, cleaner } = guardFixture('illisible');
    await guard.onAlarm();
    assert.equal(cleaner.clears, 1);
  });
});
