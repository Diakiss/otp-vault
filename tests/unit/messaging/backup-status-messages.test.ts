import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AutoLock } from '../../../src/core/vault/auto-lock.ts';
import type { StoredBackupReminder } from '../../../src/core/vault/backup-reminder.ts';
import { createVaultClient, type VaultClient } from '../../../src/messaging/client.ts';
import { parseRequest } from '../../../src/messaging/guards.ts';
import type { ImportedAccountDto } from '../../../src/messaging/protocol.ts';
import { createRouter } from '../../../src/messaging/router.ts';
import type { ExtensionPage } from '../../../src/messaging/sender-policy.ts';
import { expectOk } from '../support/result.ts';
import { FakeLockScheduler, MemoryActivityStore, MemorySettingsRepository, vaultFixture, type FakeClock } from '../core/vault/fakes.ts';
import { MemoryRecordRepository } from '../core/vault/record-fakes.ts';

const EXTENSION_ID = 'abcdefghijklmnopabcdefghijklmnop';
const ORIGIN = `chrome-extension://${EXTENSION_ID}`;
const PASSPHRASE = 'cheval correct pile agrafe';
const STATUS = { kind: 'backup/status' } as const;
const INVALID = { ok: false, error: 'message-invalide' } as const;
const FORBIDDEN = { ok: false, error: 'page-non-autorisee' } as const;

/** Secret du vecteur de la RFC 6238 : public, jamais un vrai compte. */
const ACCOUNT: ImportedAccountDto = {
  issuer: 'Exemple',
  account: 'alice@example.com',
  secret: Buffer.from('12345678901234567890').toString('base64'),
  algorithm: 'SHA-1',
  digits: 6,
  periodSeconds: 30,
};

function overTheWire(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value)) as unknown;
}

interface BrowserFixture {
  /** Client d'une page, branché sur le routeur à travers JSON, comme dans le navigateur. */
  readonly client: (page: ExtensionPage) => VaultClient;
  readonly activity: MemoryActivityStore;
  readonly clock: FakeClock;
}

/** Un navigateur : vrai coffre avec sa fiche de sauvegarde, et vrai verrouillage automatique, sur des ports en mémoire. */
function browser(): BrowserFixture {
  const vault = vaultFixture({ backups: new MemoryRecordRepository<StoredBackupReminder>() });
  const activity = new MemoryActivityStore();
  const autoLock = new AutoLock({ vault: vault.service, scheduler: new FakeLockScheduler(), activity, settings: new MemorySettingsRepository(), clock: vault.clock });
  const route = createRouter({ vault: vault.service, autoLock, clipboard: { onCopied: () => Promise.resolve() }, extensionId: EXTENSION_ID });
  const client = (page: ExtensionPage): VaultClient =>
    createVaultClient(async (message) => overTheWire(await route(overTheWire(message), { id: EXTENSION_ID, origin: ORIGIN, url: `${ORIGIN}/${page}.html` })));
  return { client, activity, clock: vault.clock };
}

describe('parseRequest : état de la sauvegarde (ADR-0016)', () => {
  it('accepte la demande, qui ne porte rien', () => {
    assert.deepEqual(parseRequest(STATUS), { ok: true, value: STATUS });
    assert.deepEqual(parseRequest({ kind: 'backup/status', vaultId: 'x' }), INVALID);
  });
});

describe('routeur : état de la sauvegarde (ADR-0016)', () => {
  it('suit le coffre de la popup et des options : aucune, à jour après l\'export, périmée après un import', async () => {
    const { client, clock } = browser();
    assert.deepEqual(await client('popup')(STATUS), { ok: false, error: 'coffre-absent' });
    expectOk(await client('onboarding')({ kind: 'vault/create', passphrase: PASSPHRASE }));
    expectOk(await client('import')({ kind: 'accounts/import', accounts: [ACCOUNT] }));
    assert.deepEqual(await client('popup')(STATUS), { ok: true, value: { state: 'aucune' } });

    const exportedAtMs = clock.now();
    expectOk(await client('options')({ kind: 'backup/export' }));
    assert.deepEqual(await client('options')(STATUS), { ok: true, value: { state: 'a-jour', exportedAtMs } });
    expectOk(await client('popup')({ kind: 'vault/lock' }));
    assert.deepEqual(await client('popup')(STATUS), { ok: true, value: { state: 'a-jour', exportedAtMs } }, 'lisible coffre verrouillé');

    expectOk(await client('popup')({ kind: 'vault/unlock', passphrase: PASSPHRASE }));
    expectOk(await client('import')({ kind: 'accounts/import', accounts: [{ ...ACCOUNT, issuer: 'Autre', secret: Buffer.from('autre secret RFC').toString('base64') }] }));
    assert.deepEqual(await client('popup')(STATUS), { ok: true, value: { state: 'perimee', exportedAtMs } });
  });

  it('n\'est pas une action de l\'utilisateur : la lecture ne repousse pas le verrouillage', async () => {
    const { client, activity } = browser();
    expectOk(await client('onboarding')({ kind: 'vault/create', passphrase: PASSPHRASE }));
    activity.stored = undefined;
    expectOk(await client('options')(STATUS));
    assert.equal(activity.stored, undefined);
  });

  it('reste refusée à l\'accueil et à la page d\'import', async () => {
    const { client } = browser();
    expectOk(await client('onboarding')({ kind: 'vault/create', passphrase: PASSPHRASE }));
    for (const page of ['onboarding', 'import'] as const) {
      assert.deepEqual(await client(page)(STATUS), FORBIDDEN, page);
    }
  });
});
