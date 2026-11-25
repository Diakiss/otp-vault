import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ClipboardGuard } from '../../../src/core/clipboard/clipboard-guard.ts';
import { AutoLock } from '../../../src/core/vault/auto-lock.ts';
import { createVaultClient, type VaultClient } from '../../../src/messaging/client.ts';
import { parseRequest } from '../../../src/messaging/guards.ts';
import { CLEAR_REQUEST, CLEARED_REPLY, isClearedReply, isClearRequest, isFromServiceWorker, NOT_CLEARED_REPLY } from '../../../src/messaging/offscreen-protocol.ts';
import { createRouter } from '../../../src/messaging/router.ts';
import type { ExtensionPage } from '../../../src/messaging/sender-policy.ts';
import { expectOk } from '../support/result.ts';
import { FakeLockScheduler, MemoryActivityStore, MemorySettingsRepository, vaultFixture } from '../core/vault/fakes.ts';

const EXTENSION_ID = 'abcdefghijklmnopabcdefghijklmnop';
const ORIGIN = `chrome-extension://${EXTENSION_ID}`;
const REFUSED = { ok: false, error: 'message-invalide' } as const;

describe('message clipboard/copied (ADR-0013)', () => {
  it('ne transporte rien : le code copié n\'est jamais envoyé au service worker', () => {
    assert.deepEqual(expectOk(parseRequest({ kind: 'clipboard/copied' })), { kind: 'clipboard/copied' });
    assert.deepEqual(parseRequest({ kind: 'clipboard/copied', code: '123456' }), REFUSED);
    assert.deepEqual(parseRequest({ kind: 'clipboard/copied', account: 'id' }), REFUSED);
  });

  it('accepte des réglages avec l\'effacement, et refuse un effacement qui n\'est pas un booléen', () => {
    const settings = { inactivityMinutes: 5, hideCodes: false, clearClipboard: false };
    assert.deepEqual(expectOk(parseRequest({ kind: 'settings/update', settings })), { kind: 'settings/update', settings });
    assert.deepEqual(parseRequest({ kind: 'settings/update', settings: { inactivityMinutes: 5, clearClipboard: 'non' } }), REFUSED);
  });

  it('programme l\'effacement depuis la popup seulement, sans repousser le verrouillage', async () => {
    const vault = vaultFixture();
    const settings = new MemorySettingsRepository();
    const activity = new MemoryActivityStore();
    const scheduled: number[] = [];
    const clipboard = new ClipboardGuard({
      scheduler: { schedule: (atMs) => Promise.resolve(void scheduled.push(atMs)) },
      cleaner: { clear: () => Promise.resolve() },
      settings,
      clock: vault.clock,
    });
    const autoLock = new AutoLock({ vault: vault.service, scheduler: new FakeLockScheduler(), activity, settings, clock: vault.clock });
    const route = createRouter({ vault: vault.service, autoLock, clipboard, extensionId: EXTENSION_ID });
    const client = (page: ExtensionPage): VaultClient =>
      createVaultClient((message) => route(message, { id: EXTENSION_ID, origin: ORIGIN, url: `${ORIGIN}/${page}.html` }));
    assert.deepEqual(await client('popup')({ kind: 'clipboard/copied' }), { ok: true, value: null });
    assert.deepEqual(scheduled, [vault.clock.now() + 30_000]);
    assert.equal(activity.stored, undefined, 'Copier ne repousse pas le verrouillage.');
    for (const page of ['options', 'import', 'onboarding'] as const) {
      assert.deepEqual(await client(page)({ kind: 'clipboard/copied' }), { ok: false, error: 'page-non-autorisee' }, page);
    }
    assert.equal(scheduled.length, 1);
  });
});

describe('protocole du document hors écran', () => {
  it('reconnaît la seule demande d\'effacement et la seule confirmation', () => {
    assert.equal(isClearRequest(CLEAR_REQUEST), true);
    assert.equal(isClearRequest({ kind: 'presse-papiers/lire' }), false);
    assert.equal(isClearRequest({ ...CLEAR_REQUEST, texte: 'x' }), false);
    assert.equal(isClearRequest('presse-papiers/effacer'), false);
    assert.equal(isClearedReply(CLEARED_REPLY), true);
    assert.equal(isClearedReply(NOT_CLEARED_REPLY), false);
    assert.equal(isClearedReply({ cleared: 'true' }), false);
    assert.equal(isClearedReply(undefined), false);
  });

  it('n\'obéit qu\'au service worker de l\'extension elle-même', () => {
    assert.equal(isFromServiceWorker({ id: EXTENSION_ID, url: `${ORIGIN}/service-worker.js` }, EXTENSION_ID), true);
    for (const sender of [
      { id: EXTENSION_ID, url: `${ORIGIN}/popup.html` },
      { id: 'ponmlkjihgfedcbaponmlkjihgfedcba', url: `${ORIGIN}/service-worker.js` },
      { url: `${ORIGIN}/service-worker.js` },
      { id: EXTENSION_ID },
      {},
    ]) {
      assert.equal(isFromServiceWorker(sender, EXTENSION_ID), false, JSON.stringify(sender));
    }
  });
});
