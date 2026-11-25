import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { secondsUntil } from '../../../src/ui/components/time.ts';
import {
  EXPIRING_SOON_SECONDS,
  isExpiringSoon,
  MIN_REFRESH_DELAY_MS,
  REFRESH_MARGIN_MS,
  refreshDelay,
  remainingFraction,
  remainingSeconds,
} from '../../../src/ui/popup/refresh-schedule.ts';

const START = Date.UTC(2026, 10, 25, 12);
const WINDOW = { validFromMs: START, expiresAtMs: START + 30_000 };

describe('secondsUntil et remainingSeconds', () => {
  it('arrondit au-dessus et ne descend jamais sous zéro', () => {
    assert.equal(secondsUntil(START + 30_000, START), 30);
    assert.equal(secondsUntil(START + 30_000, START + 29_001), 1);
    assert.equal(secondsUntil(START + 30_000, START + 30_000), 0);
    assert.equal(secondsUntil(START + 30_000, START + 45_000), 0);
    assert.equal(remainingSeconds(WINDOW, START + 10_500), 20);
  });
});

describe('remainingFraction et isExpiringSoon', () => {
  it('va de 1 au début de la fenêtre à 0 à l\'échéance, sans en sortir', () => {
    assert.equal(remainingFraction(WINDOW, START), 1);
    assert.equal(remainingFraction(WINDOW, START + 15_000), 0.5);
    assert.equal(remainingFraction(WINDOW, START + 30_000), 0);
    assert.equal(remainingFraction(WINDOW, START - 5_000), 1);
    assert.equal(remainingFraction(WINDOW, START + 40_000), 0);
    assert.equal(remainingFraction({ validFromMs: START, expiresAtMs: START }, START), 0);
  });

  it('signale les dernières secondes d\'un code', () => {
    assert.equal(isExpiringSoon(WINDOW, START + 30_000 - (EXPIRING_SOON_SECONDS + 1) * 1000), false);
    assert.equal(isExpiringSoon(WINDOW, START + 30_000 - EXPIRING_SOON_SECONDS * 1000), true);
  });

  it('reste toujours entre 0 et 1 (propriété)', () => {
    fc.assert(
      fc.property(fc.integer({ min: -60_000, max: 120_000 }), (offset) => {
        const fraction = remainingFraction(WINDOW, START + offset);
        assert.ok(fraction >= 0 && fraction <= 1);
      }),
    );
  });
});

describe('refreshDelay', () => {
  it('actualise juste après la première échéance des codes affichés', () => {
    const later = { validFromMs: START, expiresAtMs: START + 60_000 };
    assert.equal(refreshDelay([later, WINDOW], START + 10_000), 20_000 + REFRESH_MARGIN_MS);
  });

  it('n\'actualise pas une liste vide, et espace les essais si les codes reçus étaient déjà échus', () => {
    assert.equal(refreshDelay([], START), undefined);
    assert.equal(refreshDelay([WINDOW], START + 60_000), MIN_REFRESH_DELAY_MS);
  });
});
