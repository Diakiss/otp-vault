import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AutoLock } from '../../../src/core/vault/auto-lock.ts';
import { createVaultClient, type VaultClient } from '../../../src/messaging/client.ts';
import { parseRequest } from '../../../src/messaging/guards.ts';
import { createRouter } from '../../../src/messaging/router.ts';
import type { ExtensionPage } from '../../../src/messaging/sender-policy.ts';
import { expectOk } from '../support/result.ts';
import { FakeLockScheduler, MemoryActivityStore, MemorySettingsRepository, vaultFixture } from '../core/vault/fakes.ts';
import { enrolmentOf, MemoryFingerprintRepository, prfSecret } from '../core/vault/fingerprint-fakes.ts';

const EXTENSION_ID = 'abcdefghijklmnopabcdefghijklmnop';
const ORIGIN = `chrome-extension://${EXTENSION_ID}`;
const PASSPHRASE = 'cheval correct pile agrafe';
const ENROLMENT = enrolmentOf(1);
const INVALID = { ok: false, error: 'message-invalide' } as const;
const FORBIDDEN = { ok: false, error: 'page-non-autorisee' } as const;
const ENABLE = { kind: 'fingerprint/enable', passphrase: PASSPHRASE, ...ENROLMENT } as const;

function overTheWire(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value)) as unknown;
}

interface BrowserFixture {
  /** Client d'une page, branché sur le routeur à travers JSON, comme dans le navigateur. */
  readonly client: (page: ExtensionPage) => VaultClient;
  readonly scheduler: FakeLockScheduler;
  readonly fingerprints: MemoryFingerprintRepository;
}

/** Un navigateur dont le coffre est créé puis verrouillé : vrais coffre, empreinte et verrouillage automatique. */
async function browser(): Promise<BrowserFixture> {
  const fingerprints = new MemoryFingerprintRepository();
  const vault = vaultFixture({ fingerprints });
  const scheduler = new FakeLockScheduler();
  const autoLock = new AutoLock({ vault: vault.service, scheduler, activity: new MemoryActivityStore(), settings: new MemorySettingsRepository(), clock: vault.clock });
  const route = createRouter({ vault: vault.service, autoLock, clipboard: { onCopied: () => Promise.resolve() }, extensionId: EXTENSION_ID });
  const client = (page: ExtensionPage): VaultClient =>
    createVaultClient(async (message) => overTheWire(await route(overTheWire(message), { id: EXTENSION_ID, origin: ORIGIN, url: `${ORIGIN}/${page}.html` })));
  expectOk(await client('onboarding')({ kind: 'vault/create', passphrase: PASSPHRASE }));
  expectOk(await client('popup')({ kind: 'vault/lock' }));
  return { client, scheduler, fingerprints };
}

describe('parseRequest : messages de l\'empreinte (ADR-0015)', () => {
  it('accepte l\'état, qui ne porte rien', () => {
    assert.deepEqual(parseRequest({ kind: 'fingerprint/status' }), { ok: true, value: { kind: 'fingerprint/status' } });
    assert.deepEqual(parseRequest({ kind: 'fingerprint/status', passphrase: PASSPHRASE }), INVALID);
  });

  it('accepte le déverrouillage avec le seul secret PRF', () => {
    const request = { kind: 'vault/unlock-fingerprint', prfSecret: ENROLMENT.prfSecret };
    assert.deepEqual(parseRequest(request), { ok: true, value: request });
    assert.deepEqual(parseRequest({ kind: 'vault/unlock-fingerprint' }), INVALID);
    assert.deepEqual(parseRequest({ ...request, passphrase: PASSPHRASE }), INVALID);
    assert.deepEqual(parseRequest({ ...request, prfSecret: 42 }), INVALID);
    assert.deepEqual(parseRequest({ ...request, prfSecret: 'A'.repeat(2049) }), INVALID);
  });

  it('accepte l\'activation : phrase de passe, identifiant de clé d\'accès, sel et secret PRF', () => {
    assert.deepEqual(parseRequest(ENABLE), { ok: true, value: ENABLE });
    for (const field of ['passphrase', 'credentialId', 'prfSalt', 'prfSecret'] as const) {
      const missing = Object.fromEntries(Object.entries(ENABLE).filter(([key]) => key !== field));
      assert.deepEqual(parseRequest(missing), INVALID, `${field} absent`);
      assert.deepEqual(parseRequest({ ...ENABLE, [field]: null }), INVALID, `${field} nul`);
    }
    assert.deepEqual(parseRequest({ ...ENABLE, credentialId: 'A'.repeat(2049) }), INVALID);
    assert.deepEqual(parseRequest({ ...ENABLE, passphrase: 'a'.repeat(4097) }), INVALID);
    assert.deepEqual(parseRequest({ ...ENABLE, userHandle: 'AAAA' }), INVALID);
  });

  it('accepte la désactivation avec la seule phrase de passe', () => {
    const request = { kind: 'fingerprint/disable', passphrase: PASSPHRASE };
    assert.deepEqual(parseRequest(request), { ok: true, value: request });
    assert.deepEqual(parseRequest({ kind: 'fingerprint/disable' }), INVALID);
    assert.deepEqual(parseRequest({ ...request, prfSecret: ENROLMENT.prfSecret }), INVALID);
  });
});

describe('Routeur : empreinte, de la page au coffre (ADR-0015)', () => {
  it('active l\'empreinte depuis les options, puis la popup déverrouille avec elle', async () => {
    const { client, scheduler } = await browser();
    assert.equal(expectOk(await client('options')({ kind: 'fingerprint/status' })).state, 'inactive');
    expectOk(await client('options')(ENABLE));
    assert.deepEqual(expectOk(await client('popup')({ kind: 'fingerprint/status' })), {
      state: 'active',
      credentialId: ENROLMENT.credentialId,
      prfSalt: ENROLMENT.prfSalt,
      passphraseDue: false,
    });
    scheduler.scheduledAt = undefined;
    expectOk(await client('popup')({ kind: 'vault/unlock-fingerprint', prfSecret: ENROLMENT.prfSecret }));
    assert.deepEqual(expectOk(await client('popup')({ kind: 'vault/status' })), { state: 'deverrouille' });
    assert.notEqual(scheduler.scheduledAt, undefined, 'verrouillage automatique programmé');
  });

  it('renvoie les refus de l\'empreinte à la page', async () => {
    const { client, fingerprints } = await browser();
    assert.deepEqual(await client('popup')({ kind: 'vault/unlock-fingerprint', prfSecret: ENROLMENT.prfSecret }), { ok: false, error: 'empreinte-inactive' });
    expectOk(await client('options')(ENABLE));
    assert.deepEqual(await client('popup')({ kind: 'vault/unlock-fingerprint', prfSecret: prfSecret(2) }), { ok: false, error: 'empreinte-refusee' });
    assert.deepEqual(await client('options')({ ...ENABLE, passphrase: 'pas la bonne phrase' }), { ok: false, error: 'phrase-incorrecte' });
    expectOk(await client('options')({ kind: 'fingerprint/disable', passphrase: PASSPHRASE }));
    assert.equal(fingerprints.stored, undefined);
  });

  it('réserve l\'activation et la désactivation aux options, le déverrouillage à la popup', async () => {
    const { client } = await browser();
    for (const page of ['popup', 'onboarding', 'import'] as const) {
      assert.deepEqual(await client(page)(ENABLE), FORBIDDEN, page);
      assert.deepEqual(await client(page)({ kind: 'fingerprint/disable', passphrase: PASSPHRASE }), FORBIDDEN, page);
    }
    for (const page of ['options', 'onboarding', 'import'] as const) {
      assert.deepEqual(await client(page)({ kind: 'vault/unlock-fingerprint', prfSecret: ENROLMENT.prfSecret }), FORBIDDEN, page);
    }
    for (const page of ['onboarding', 'import'] as const) {
      assert.deepEqual(await client(page)({ kind: 'fingerprint/status' }), FORBIDDEN, page);
    }
  });
});
