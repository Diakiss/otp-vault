import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkSettings, DEFAULT_SETTINGS, parseSettings } from '../../../../src/core/vault/settings.ts';
import { expectOk } from '../../support/result.ts';

describe('réglages : masquage des codes (ADR-0011)', () => {
  it('relit le masquage des codes, et toujours les réglages enregistrés sans lui', () => {
    assert.deepEqual(parseSettings({ inactivityMinutes: 10, hideCodes: true }), { inactivityMinutes: 10, hideCodes: true });
    assert.deepEqual(parseSettings({ inactivityMinutes: 10, hideCodes: false }), { inactivityMinutes: 10, hideCodes: false });
    assert.deepEqual(parseSettings({ inactivityMinutes: 10 }), { inactivityMinutes: 10 });
  });

  it('redonne les réglages par défaut pour un masquage illisible ou un délai invalide', () => {
    for (const value of [
      { inactivityMinutes: 10, hideCodes: 'oui' },
      { inactivityMinutes: 10, hideCodes: 1 },
      { inactivityMinutes: 10, hideCodes: null },
      { inactivityMinutes: 0, hideCodes: true },
      { inactivityMinutes: 10, hideCodes: true, autre: 1 },
      { hideCodes: true },
    ]) {
      assert.deepEqual(parseSettings(value), DEFAULT_SETTINGS, JSON.stringify(value));
    }
  });

  it('garde le masquage demandé en validant le délai', () => {
    assert.deepEqual(expectOk(checkSettings({ inactivityMinutes: 20, hideCodes: true })), { inactivityMinutes: 20, hideCodes: true });
    assert.deepEqual(expectOk(checkSettings({ inactivityMinutes: 20, hideCodes: false })), { inactivityMinutes: 20, hideCodes: false });
    assert.deepEqual(checkSettings({ inactivityMinutes: 61, hideCodes: true }), { ok: false, error: 'delai-invalide' });
  });
});
