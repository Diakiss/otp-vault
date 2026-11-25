import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { alarmScheduler, type AlarmsLike } from '../../../src/infrastructure/chrome-alarm-scheduler.ts';
import { CLIPBOARD_ALARM, clipboardScheduler, offscreenClipboardCleaner, type OffscreenLike, type RuntimeLike } from '../../../src/infrastructure/chrome-clipboard.ts';
import { CLEAR_REQUEST, CLEARED_REPLY, NOT_CLEARED_REPLY } from '../../../src/messaging/offscreen-protocol.ts';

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

/** Document hors écran factice : journal des appels, réponse configurable. */
function offscreenFixture(reply: unknown, alreadyOpen = false): { readonly offscreen: OffscreenLike; readonly runtime: RuntimeLike; readonly log: string[] } {
  const log: string[] = [];
  let open = alreadyOpen;
  const offscreen: OffscreenLike = {
    createDocument: (parameters) => {
      log.push(`créer ${parameters.url} ${parameters.reasons.join(',')}`);
      open = true;
      return Promise.resolve();
    },
    closeDocument: () => {
      log.push('fermer');
      open = false;
      return Promise.resolve();
    },
  };
  const runtime: RuntimeLike = {
    getURL: (file) => `chrome-extension://id/${file}`,
    getContexts: (filter) => {
      log.push(`chercher ${String(filter.contextTypes)} ${String(filter.documentUrls)}`);
      return Promise.resolve(open ? [{}] : []);
    },
    sendMessage: (message) => {
      log.push(`envoyer ${JSON.stringify(message)}`);
      return Promise.resolve(reply);
    },
  };
  return { offscreen, runtime, log };
}

describe('alarmes nommées', () => {
  it('programme et annule une alarme, et l\'effacement a la sienne', async () => {
    const alarms = new FakeAlarms();
    const scheduler = alarmScheduler(alarms, 'essai');
    await scheduler.schedule(1000);
    await clipboardScheduler(alarms).schedule(2000);
    assert.deepEqual([...alarms.alarms], [['essai', 1000], [CLIPBOARD_ALARM, 2000]]);
    await scheduler.cancel();
    assert.deepEqual([...alarms.alarms.keys()], [CLIPBOARD_ALARM]);
  });
});

describe('effacement par le document hors écran', () => {
  it('ouvre le document, demande l\'effacement, puis le referme', async () => {
    const { offscreen, runtime, log } = offscreenFixture(CLEARED_REPLY);
    await offscreenClipboardCleaner(offscreen, runtime).clear();
    assert.deepEqual(log, [
      'chercher OFFSCREEN_DOCUMENT chrome-extension://id/offscreen.html',
      'créer offscreen.html CLIPBOARD',
      `envoyer ${JSON.stringify(CLEAR_REQUEST)}`,
      'fermer',
    ]);
  });

  it('réutilise un document resté ouvert', async () => {
    const { offscreen, runtime, log } = offscreenFixture(CLEARED_REPLY, true);
    await offscreenClipboardCleaner(offscreen, runtime).clear();
    assert.equal(log.some((line) => line.startsWith('créer')), false);
    assert.equal(log.at(-1), 'fermer');
  });

  it('signale un effacement non confirmé, et referme quand même le document', async () => {
    const { offscreen, runtime, log } = offscreenFixture(NOT_CLEARED_REPLY);
    await assert.rejects(offscreenClipboardCleaner(offscreen, runtime).clear(), /non confirmé/);
    assert.equal(log.at(-1), 'fermer');
  });
});
