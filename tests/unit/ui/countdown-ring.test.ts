import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RING_CIRCUMFERENCE, RING_RADIUS, RING_SIZE, ringDashOffset } from '../../../src/ui/popup/countdown-ring.ts';

const FULL = 50.27;

describe('ringDashOffset', () => {
  it('trace un cercle de rayon 8 dans un carré de 20 unités', () => {
    assert.equal(RING_SIZE, 20);
    assert.equal(RING_RADIUS, 8);
    assert.equal(RING_CIRCUMFERENCE, 16 * Math.PI);
  });

  it('montre tout le tour au début du code, plus rien à la fin, et la part qui reste entre les deux', () => {
    assert.equal(ringDashOffset(1), 0);
    assert.equal(ringDashOffset(0), FULL);
    assert.equal(ringDashOffset(0.5), 25.13);
    assert.equal(ringDashOffset(0.25), 37.7);
  });

  it('ramène une part hors bornes à la borne, et compte une part illisible pour nulle', () => {
    assert.equal(ringDashOffset(2), 0);
    assert.equal(ringDashOffset(-1), FULL);
    assert.equal(ringDashOffset(Number.NaN), FULL);
    assert.equal(ringDashOffset(Number.POSITIVE_INFINITY), FULL);
  });
});
