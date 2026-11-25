import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  checkInactivityMinutes,
  DEFAULT_INACTIVITY_MINUTES,
  isLockDue,
  lockDeadline,
  locksOnIdleState,
} from '../../../../src/core/vault/lock-policy.ts';
import { expectOk } from '../../support/result.ts';

const LAST_ACTIVITY = Date.UTC(2026, 10, 25, 12);
const MINUTE = 60_000;

describe('checkInactivityMinutes', () => {
  it('accepte un nombre entier de minutes, de 1 à 60, 5 par défaut', () => {
    assert.equal(DEFAULT_INACTIVITY_MINUTES, 5);
    for (const minutes of [1, 5, 60]) {
      assert.equal(expectOk(checkInactivityMinutes(minutes)), minutes);
    }
    for (const minutes of [0, 61, 1.5, -5, Number.NaN]) {
      assert.deepEqual(checkInactivityMinutes(minutes), { ok: false, error: 'delai-invalide' }, String(minutes));
    }
  });
});

describe('isLockDue', () => {
  it('verrouille à l\'échéance, pas avant', () => {
    assert.equal(lockDeadline(LAST_ACTIVITY, 5), LAST_ACTIVITY + 5 * MINUTE);
    assert.ok(!isLockDue(LAST_ACTIVITY, 5, LAST_ACTIVITY));
    assert.ok(!isLockDue(LAST_ACTIVITY, 5, LAST_ACTIVITY + 5 * MINUTE - 1));
    assert.ok(isLockDue(LAST_ACTIVITY, 5, LAST_ACTIVITY + 5 * MINUTE));
  });

  it('verrouille par prudence si l\'horloge est revenue avant la dernière activité', () => {
    assert.ok(isLockDue(LAST_ACTIVITY, 60, LAST_ACTIVITY - 1));
  });
});

describe('locksOnIdleState', () => {
  it('verrouille quand la session de l\'ordinateur se verrouille, pas sur une simple inactivité', () => {
    assert.ok(locksOnIdleState('locked'));
    assert.ok(!locksOnIdleState('idle'));
    assert.ok(!locksOnIdleState('active'));
  });
});
