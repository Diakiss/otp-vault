import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { clampSelection, moveSelection } from '../../../src/ui/popup/list-navigation.ts';

describe('moveSelection et clampSelection', () => {
  it('descend et remonte sans dépasser les bords ni boucler', () => {
    assert.equal(moveSelection(0, 1, 3), 1);
    assert.equal(moveSelection(2, 1, 3), 2);
    assert.equal(moveSelection(0, -1, 3), 0);
    assert.equal(moveSelection(-1, 1, 3), 0);
  });

  it('ne sélectionne rien dans une liste vide, et ramène une sélection périmée dans la liste', () => {
    assert.equal(moveSelection(0, 1, 0), -1);
    assert.equal(clampSelection(5, 2), 1);
    assert.equal(clampSelection(-1, 2), 0);
    assert.equal(clampSelection(3, 0), -1);
  });

  it('donne toujours une ligne de la liste, ou -1 pour une liste vide (propriété)', () => {
    fc.assert(
      fc.property(fc.integer({ min: -5, max: 50 }), fc.integer({ min: -3, max: 3 }), fc.nat(40), (current, delta, count) => {
        const next = moveSelection(current, delta, count);
        assert.equal(next === -1, count === 0);
        assert.ok(next < count);
      }),
    );
  });
});
