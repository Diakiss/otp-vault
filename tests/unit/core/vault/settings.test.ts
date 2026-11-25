import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkSettings, DEFAULT_SETTINGS, parseSettings } from '../../../../src/core/vault/settings.ts';
import { expectOk } from '../../support/result.ts';

describe('parseSettings', () => {
  it('relit des réglages stockés valides', () => {
    assert.deepEqual(parseSettings({ inactivityMinutes: 15 }), { inactivityMinutes: 15 });
  });

  it('redonne les réglages par défaut (5 min) pour une valeur illisible ou hors limites', () => {
    assert.deepEqual(DEFAULT_SETTINGS, { inactivityMinutes: 5 });
    for (const value of [undefined, null, 'x', [], {}, { inactivityMinutes: 0 }, { inactivityMinutes: 61 }, { inactivityMinutes: '5' }, { inactivityMinutes: 5, autre: 1 }]) {
      assert.deepEqual(parseSettings(value), DEFAULT_SETTINGS, JSON.stringify(value));
    }
  });
});

describe('checkSettings', () => {
  it('accepte un délai de 1 à 60 minutes et refuse le reste', () => {
    assert.deepEqual(expectOk(checkSettings({ inactivityMinutes: 60 })), { inactivityMinutes: 60 });
    assert.deepEqual(checkSettings({ inactivityMinutes: 0 }), { ok: false, error: 'delai-invalide' });
    assert.deepEqual(checkSettings({ inactivityMinutes: 2.5 }), { ok: false, error: 'delai-invalide' });
  });
});
