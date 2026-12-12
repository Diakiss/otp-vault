import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { encodeBase32 } from '../../../src/core/otp/base32.ts';
import { AutoLock } from '../../../src/core/vault/auto-lock.ts';
import { createVaultClient, type VaultClient } from '../../../src/messaging/client.ts';
import { parseRequest } from '../../../src/messaging/guards.ts';
import type { ImportedAccountDto } from '../../../src/messaging/protocol.ts';
import { createRouter } from '../../../src/messaging/router.ts';
import type { ExtensionPage } from '../../../src/messaging/sender-policy.ts';
import { expectOk } from '../support/result.ts';
import { FakeLockScheduler, MemoryActivityStore, MemorySettingsRepository, vaultFixture } from '../core/vault/fakes.ts';

const EXTENSION_ID = 'abcdefghijklmnopabcdefghijklmnop';
const ORIGIN = `chrome-extension://${EXTENSION_ID}`;
const PASSPHRASE = 'cheval correct pile agrafe';
const INVALID = { ok: false, error: 'message-invalide' } as const;
const FORBIDDEN = { ok: false, error: 'page-non-autorisee' } as const;

/** Secrets des vecteurs de la RFC 6238 : publics, jamais de vrais comptes. */
const SECRETS = ['12345678901234567890', '12345678901234567890123456789012'];
const ACCOUNTS: readonly ImportedAccountDto[] = [
  { issuer: 'Exemple', account: 'alice@example.com', secret: Buffer.from(SECRETS[0] ?? '').toString('base64'), algorithm: 'SHA-1', digits: 6, periodSeconds: 30 },
  { issuer: 'Banque', account: 'bob', secret: Buffer.from(SECRETS[1] ?? '').toString('base64'), algorithm: 'SHA-256', digits: 8, periodSeconds: 60 },
];

function overTheWire(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value)) as unknown;
}

interface BrowserFixture {
  /** Client d'une page, branché sur le routeur à travers JSON, comme dans le navigateur. */
  readonly client: (page: ExtensionPage) => VaultClient;
  readonly activity: MemoryActivityStore;
}

/** Un navigateur : vrai coffre et vrai verrouillage automatique, sur des ports en mémoire. */
function browser(): BrowserFixture {
  const vault = vaultFixture();
  const activity = new MemoryActivityStore();
  const autoLock = new AutoLock({ vault: vault.service, scheduler: new FakeLockScheduler(), activity, settings: new MemorySettingsRepository(), clock: vault.clock });
  const route = createRouter({ vault: vault.service, autoLock, clipboard: { onCopied: () => Promise.resolve() }, extensionId: EXTENSION_ID });
  const client = (page: ExtensionPage): VaultClient =>
    createVaultClient(async (message) => overTheWire(await route(overTheWire(message), { id: EXTENSION_ID, origin: ORIGIN, url: `${ORIGIN}/${page}.html` })));
  return { client, activity };
}

/** Navigateur dont le coffre, ouvert, contient les deux comptes. */
async function browserWithAccounts(): Promise<BrowserFixture> {
  const fixture = browser();
  expectOk(await fixture.client('onboarding')({ kind: 'vault/create', passphrase: PASSPHRASE }));
  expectOk(await fixture.client('import')({ kind: 'accounts/import', accounts: ACCOUNTS }));
  return fixture;
}

describe('parseRequest : messages de sauvegarde (ADR-0014)', () => {
  it('accepte l\'export, qui ne porte rien', () => {
    assert.deepEqual(parseRequest({ kind: 'backup/export' }), { ok: true, value: { kind: 'backup/export' } });
    assert.deepEqual(parseRequest({ kind: 'backup/export', passphrase: PASSPHRASE }), INVALID);
  });

  it('accepte l\'import avec toute valeur JSON comme sauvegarde : le coffre la relit ensuite (propriété)', () => {
    fc.assert(
      fc.property(fc.jsonValue(), fc.string({ maxLength: 64 }), (backup, passphrase) => {
        const request = overTheWire({ kind: 'backup/import', backup, passphrase });
        assert.deepEqual(parseRequest(request), { ok: true, value: request });
      }),
      { numRuns: 300 },
    );
  });

  it('refuse un import à clé manquante ou en trop, ou dont la phrase de passe est mal formée', () => {
    const longest = 'a'.repeat(4096);
    expectOk(parseRequest({ kind: 'backup/import', backup: {}, passphrase: longest }));
    const refused: unknown[] = [
      { kind: 'backup/import', passphrase: PASSPHRASE },
      { kind: 'backup/import', backup: {} },
      { kind: 'backup/import', backup: {}, passphrase: PASSPHRASE, extra: 1 },
      { kind: 'backup/import', backup: {}, passphrase: 1234 },
      { kind: 'backup/import', backup: {}, passphrase: null },
      { kind: 'backup/import', backup: {}, passphrase: [PASSPHRASE] },
      { kind: 'backup/import', backup: {}, passphrase: `${longest}a` },
    ];
    for (const value of refused) {
      assert.deepEqual(parseRequest(value), INVALID, JSON.stringify(value).slice(0, 80));
    }
  });
});

describe('routeur : sauvegarde à travers JSON (ADR-0014)', () => {
  it('exporte depuis les options un fichier sans aucun secret ni libellé en clair', async () => {
    const source = await browserWithAccounts();
    source.activity.stored = undefined;
    const backup = expectOk(await source.client('options')({ kind: 'backup/export' }));
    const text = JSON.stringify(backup);
    const forbidden = ACCOUNTS.flatMap(({ issuer, account, secret }) => [issuer, account, secret]);
    for (const secret of SECRETS) {
      forbidden.push(secret, encodeBase32(Buffer.from(secret)), Buffer.from(secret).toString('hex'));
    }
    for (const value of forbidden) {
      assert.equal(text.includes(value), false, `« ${value} » ne doit pas apparaître dans la sauvegarde`);
    }
    assert.equal(typeof source.activity.stored, 'number', 'l\'export est une action de l\'utilisateur');
  });

  it('restaure depuis l\'accueil d\'un navigateur neuf : la popup y affiche les mêmes codes', async () => {
    const source = await browserWithAccounts();
    const backup = expectOk(await source.client('options')({ kind: 'backup/export' }));
    const target = browser();
    assert.deepEqual(await target.client('onboarding')({ kind: 'backup/import', backup, passphrase: PASSPHRASE }), {
      ok: true,
      value: { added: 2, duplicates: 0 },
    });
    const codes = async (fixture: BrowserFixture): Promise<unknown> =>
      expectOk(await fixture.client('popup')({ kind: 'codes/list', trigger: 'user' })).map(({ issuer, account, code }) => ({ issuer, account, code }));
    assert.deepEqual(await codes(target), await codes(source));
  });

  it('fusionne depuis les options, et ne repousse le verrouillage qu\'après un import réussi', async () => {
    const backup = expectOk(await (await browserWithAccounts()).client('options')({ kind: 'backup/export' }));
    const target = browser();
    expectOk(await target.client('onboarding')({ kind: 'vault/create', passphrase: 'la phrase de passe de ce navigateur' }));
    target.activity.stored = undefined;
    assert.deepEqual(await target.client('options')({ kind: 'backup/import', backup, passphrase: 'pas la bonne phrase de passe' }), {
      ok: false,
      error: 'phrase-incorrecte',
    });
    assert.equal(target.activity.stored, undefined);
    assert.deepEqual(await target.client('options')({ kind: 'backup/import', backup, passphrase: PASSPHRASE }), { ok: true, value: { added: 2, duplicates: 0 } });
    assert.equal(typeof target.activity.stored, 'number');
  });

  it('refuse l\'export et l\'import aux pages qui n\'en ont pas le droit', async () => {
    const fixture = await browserWithAccounts();
    const backup = expectOk(await fixture.client('options')({ kind: 'backup/export' }));
    for (const page of ['popup', 'import', 'onboarding'] as const) {
      assert.deepEqual(await fixture.client(page)({ kind: 'backup/export' }), FORBIDDEN, `${page} : export`);
    }
    for (const page of ['popup', 'import'] as const) {
      assert.deepEqual(await fixture.client(page)({ kind: 'backup/import', backup, passphrase: PASSPHRASE }), FORBIDDEN, `${page} : import`);
    }
  });
});
