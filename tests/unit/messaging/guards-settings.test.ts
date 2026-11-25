import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { parseRequest } from '../../../src/messaging/guards.ts';
import { expectOk } from '../support/result.ts';

const REFUSED = { ok: false, error: 'message-invalide' } as const;

describe('parseRequest : réglages avec masquage des codes (ADR-0011)', () => {
  it('accepte le délai seul, ou le délai et le masquage des codes', () => {
    fc.assert(
      fc.property(fc.integer(), fc.boolean(), (inactivityMinutes, hideCodes) => {
        const withDisplay = { kind: 'settings/update', settings: { inactivityMinutes, hideCodes } };
        assert.deepEqual(expectOk(parseRequest(withDisplay)), withDisplay);
        const lockOnly = { kind: 'settings/update', settings: { inactivityMinutes } };
        assert.deepEqual(expectOk(parseRequest(lockOnly)), lockOnly);
      }),
    );
  });

  it('refuse un masquage qui n\'est pas un booléen, un délai absent ou une clé en trop', () => {
    for (const settings of [
      { inactivityMinutes: 5, hideCodes: 'true' },
      { inactivityMinutes: 5, hideCodes: 1 },
      { inactivityMinutes: 5, hideCodes: null },
      { inactivityMinutes: '5', hideCodes: true },
      { hideCodes: true },
      { inactivityMinutes: 5, hideCodes: true, autre: true },
    ]) {
      assert.deepEqual(parseRequest({ kind: 'settings/update', settings }), REFUSED, JSON.stringify(settings));
    }
  });
});
