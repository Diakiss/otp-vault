import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createTotpParameters } from '../../../src/core/otp/otp-parameters.ts';
import { AutoLock } from '../../../src/core/vault/auto-lock.ts';
import { createVaultClient, type VaultClient } from '../../../src/messaging/client.ts';
import { createRouter } from '../../../src/messaging/router.ts';
import type { ExtensionPage } from '../../../src/messaging/sender-policy.ts';
import { ascii } from '../support/bytes.ts';
import { expectOk } from '../support/result.ts';
import { FakeLockScheduler, MemoryActivityStore, MemorySettingsRepository, vaultFixture } from '../core/vault/fakes.ts';

const EXTENSION_ID = 'abcdefghijklmnopabcdefghijklmnop';
const ORIGIN = `chrome-extension://${EXTENSION_ID}`;
const PASSPHRASE = 'cheval correct pile agrafe';
const REFUSED = { ok: false, error: 'page-non-autorisee' } as const;

/** Vrai coffre et vrai verrouillage automatique ; un client par page, à travers JSON comme dans le navigateur. */
function pagesFixture(): { readonly client: (page: ExtensionPage) => VaultClient; readonly settings: MemorySettingsRepository; readonly service: ReturnType<typeof vaultFixture>['service'] } {
  const vault = vaultFixture();
  const settings = new MemorySettingsRepository();
  const autoLock = new AutoLock({ vault: vault.service, scheduler: new FakeLockScheduler(), activity: new MemoryActivityStore(), settings, clock: vault.clock });
  // Effacement du presse-papiers (ADR-0013) : sans objet ici, testé à part (router-clipboard.test.ts).
  const clipboard = { onCopied: () => Promise.resolve() };
  const route = createRouter({ vault: vault.service, autoLock, clipboard, extensionId: EXTENSION_ID });
  const client = (page: ExtensionPage): VaultClient =>
    createVaultClient(async (message) => {
      const sender = { id: EXTENSION_ID, origin: ORIGIN, url: `${ORIGIN}/${page}.html` };
      return JSON.parse(JSON.stringify(await route(JSON.parse(JSON.stringify(message)) as unknown, sender))) as unknown;
    });
  return { client, settings, service: vault.service };
}

describe('routeur : droits des pages de la phase 6 (ADR-0011)', () => {
  it('laisse la popup lire les réglages, pas les modifier', async () => {
    const { client } = pagesFixture();
    assert.deepEqual(await client('popup')({ kind: 'settings/get' }), { ok: true, value: { inactivityMinutes: 5 } });
    assert.deepEqual(await client('popup')({ kind: 'settings/update', settings: { inactivityMinutes: 5, hideCodes: true } }), REFUSED);
  });

  it('transmet le masquage des codes choisi dans les options jusqu\'à la popup', async () => {
    const { client, settings } = pagesFixture();
    assert.deepEqual(await client('options')({ kind: 'settings/update', settings: { inactivityMinutes: 15, hideCodes: true } }), {
      ok: true,
      value: { inactivityMinutes: 15, hideCodes: true },
    });
    assert.deepEqual(settings.stored, { inactivityMinutes: 15, hideCodes: true });
    assert.deepEqual(await client('popup')({ kind: 'settings/get' }), { ok: true, value: { inactivityMinutes: 15, hideCodes: true } });
  });

  it('ne laisse plus la page d\'options supprimer un compte : la popup s\'en charge', async () => {
    const { client, service } = pagesFixture();
    expectOk(await client('onboarding')({ kind: 'vault/create', passphrase: PASSPHRASE }));
    const parameters = expectOk(createTotpParameters({ secret: ascii('12345678901234567890'), algorithm: 'SHA-1', digits: 6, periodSeconds: 30 }));
    expectOk(await service.importAccounts([{ issuer: 'Exemple', account: 'alice', parameters }]));
    const [account] = expectOk(await client('popup')({ kind: 'codes/list', trigger: 'user' }));
    assert.ok(account);
    assert.deepEqual(await client('options')({ kind: 'accounts/delete', id: account.id }), REFUSED);
    assert.deepEqual(await client('popup')({ kind: 'accounts/delete', id: account.id }), { ok: true, value: null });
  });
});
