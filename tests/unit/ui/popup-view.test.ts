import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { requiresStatusRefresh, viewOfStatus } from '../../../src/ui/popup/popup-view.ts';

describe('viewOfStatus et requiresStatusRefresh', () => {
  it('choisit l\'écran de la popup selon l\'état du coffre', () => {
    assert.deepEqual(viewOfStatus({ state: 'absent' }), { kind: 'absent' });
    assert.deepEqual(viewOfStatus({ state: 'verrouille', nextAttemptAtMs: 42 }), { kind: 'verrouille', nextAttemptAtMs: 42 });
    assert.deepEqual(viewOfStatus({ state: 'deverrouille' }), { kind: 'deverrouille' });
  });

  it('relit l\'état du coffre seulement s\'il a été verrouillé ou effacé entre-temps', () => {
    assert.equal(requiresStatusRefresh('coffre-verrouille'), true);
    assert.equal(requiresStatusRefresh('coffre-absent'), true);
    assert.equal(requiresStatusRefresh('erreur-interne'), false);
    assert.equal(requiresStatusRefresh('compte-introuvable'), false);
  });
});
