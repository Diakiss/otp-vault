import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  delayAfter,
  FIRST_DELAY_MS,
  MAX_DELAY_MS,
  nextAttemptAt,
  NO_FAILURE,
  parseThrottle,
  recordFailure,
} from '../../../../src/core/vault/unlock-throttle.ts';

const NOW = Date.UTC(2026, 10, 25, 12);

describe('delayAfter', () => {
  it('n\'impose rien aux 4 premiers échecs, puis 30 s au 5e, en doublant jusqu\'à 1 h', () => {
    assert.deepEqual([1, 2, 3, 4].map(delayAfter), [0, 0, 0, 0]);
    assert.deepEqual([5, 6, 7, 8].map(delayAfter), [30_000, 60_000, 120_000, 240_000]);
    assert.equal(FIRST_DELAY_MS, 30_000);
    assert.equal(delayAfter(11), 30_000 * 2 ** 6);
    assert.equal(delayAfter(12), MAX_DELAY_MS);
    assert.equal(delayAfter(10_000), MAX_DELAY_MS);
  });
});

describe('recordFailure et nextAttemptAt', () => {
  it('comptent les échecs et fixent l\'instant de la prochaine tentative', () => {
    let state = NO_FAILURE;
    for (let failure = 1; failure <= 5; failure += 1) {
      state = recordFailure(state, NOW);
    }
    assert.deepEqual(state, { failures: 5, retryAtMs: NOW + 30_000 });
    assert.equal(nextAttemptAt(state, NOW), NOW + 30_000);
    assert.equal(nextAttemptAt(NO_FAILURE, NOW), 0);
  });

  it('n\'imposent jamais plus d\'une heure, même si l\'horloge a reculé', () => {
    const stateFromTheFuture = { failures: 20, retryAtMs: NOW + 10 * MAX_DELAY_MS };
    assert.equal(nextAttemptAt(stateFromTheFuture, NOW), NOW + MAX_DELAY_MS);
  });
});

describe('parseThrottle', () => {
  it('relit un état stocké', () => {
    assert.deepEqual(parseThrottle({ failures: 6, retryAtMs: NOW }), { failures: 6, retryAtMs: NOW });
  });

  it('remplace une valeur illisible par « aucun échec »', () => {
    const values = [undefined, null, 'x', [], { failures: 1 }, { failures: -1, retryAtMs: 0 }, { failures: 1.5, retryAtMs: 0 }, { failures: 1, retryAtMs: '0' }, { failures: 1, retryAtMs: 0, autre: 1 }];
    for (const value of values) {
      assert.deepEqual(parseThrottle(value), NO_FAILURE, JSON.stringify(value));
    }
  });
});
