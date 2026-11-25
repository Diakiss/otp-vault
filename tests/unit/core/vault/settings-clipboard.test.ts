import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkSettings, clearsClipboard, DEFAULT_SETTINGS, hasSettingsShape, parseSettings } from '../../../../src/core/vault/settings.ts';
import { expectOk } from '../../support/result.ts';

describe('réglages : effacement du presse-papiers (ADR-0013)', () => {
  it('relit l\'effacement, seul ou avec le masquage des codes', () => {
    assert.deepEqual(parseSettings({ inactivityMinutes: 10, clearClipboard: false }), { inactivityMinutes: 10, clearClipboard: false });
    assert.deepEqual(parseSettings({ inactivityMinutes: 10, hideCodes: true, clearClipboard: true }), {
      inactivityMinutes: 10,
      hideCodes: true,
      clearClipboard: true,
    });
  });

  it('redonne les réglages par défaut pour un effacement illisible', () => {
    for (const value of [
      { inactivityMinutes: 10, clearClipboard: 'non' },
      { inactivityMinutes: 10, clearClipboard: 0 },
      { inactivityMinutes: 10, hideCodes: 'oui', clearClipboard: true },
      { inactivityMinutes: 10, clearClipboard: true, autre: 1 },
      { clearClipboard: true },
    ]) {
      assert.deepEqual(parseSettings(value), DEFAULT_SETTINGS, JSON.stringify(value));
    }
  });

  it('active l\'effacement sauf s\'il a été désactivé', () => {
    assert.equal(clearsClipboard(DEFAULT_SETTINGS), true);
    assert.equal(clearsClipboard({ inactivityMinutes: 5, clearClipboard: true }), true);
    assert.equal(clearsClipboard({ inactivityMinutes: 5, clearClipboard: false }), false);
  });

  it('garde l\'effacement demandé en validant le délai', () => {
    assert.deepEqual(expectOk(checkSettings({ inactivityMinutes: 20, clearClipboard: false })), { inactivityMinutes: 20, clearClipboard: false });
    assert.deepEqual(checkSettings({ inactivityMinutes: 0, clearClipboard: false }), { ok: false, error: 'delai-invalide' });
  });

  it('ne reconnaît que les formes prévues', () => {
    assert.equal(hasSettingsShape({ inactivityMinutes: 1, clearClipboard: 'x' }), true);
    assert.equal(hasSettingsShape({ inactivityMinutes: 1, couleur: 'bleu' }), false);
    assert.equal(hasSettingsShape([]), false);
  });
});
