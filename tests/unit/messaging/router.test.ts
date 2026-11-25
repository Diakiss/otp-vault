import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createTotpParameters } from '../../../src/core/otp/otp-parameters.ts';
import { generateTotp, type TotpCode } from '../../../src/core/otp/totp.ts';
import { AutoLock } from '../../../src/core/vault/auto-lock.ts';
import type { VaultRepository } from '../../../src/core/vault/ports.ts';
import { createVaultClient, type VaultClient } from '../../../src/messaging/client.ts';
import type { ImportedAccountDto } from '../../../src/messaging/protocol.ts';
import { createRouter, type Router } from '../../../src/messaging/router.ts';
import type { ExtensionPage, SenderLike } from '../../../src/messaging/sender-policy.ts';
import { expectOk } from '../support/result.ts';
import { FakeLockScheduler, MemoryActivityStore, MemorySettingsRepository, vaultFixture, type VaultFixture } from '../core/vault/fakes.ts';

const EXTENSION_ID = 'abcdefghijklmnopabcdefghijklmnop';
const ORIGIN = `chrome-extension://${EXTENSION_ID}`;
const PASSPHRASE = 'cheval correct pile agrafe';
const NEW_PASSPHRASE = 'une toute nouvelle phrase de passe';
const MINUTE = 60_000;
const REFUSED = { ok: false, error: 'message-invalide' } as const;

/** Secrets des vecteurs de la RFC 6238 : publics, jamais de vrais comptes. */
const ALICE: ImportedAccountDto = {
  issuer: 'Exemple',
  account: 'alice@example.com',
  secret: Buffer.from('12345678901234567890').toString('base64'),
  algorithm: 'SHA-1',
  digits: 6,
  periodSeconds: 30,
};
const BOB: ImportedAccountDto = {
  issuer: 'Banque',
  account: 'bob',
  secret: Buffer.from('12345678901234567890123456789012').toString('base64'),
  algorithm: 'SHA-256',
  digits: 8,
  periodSeconds: 60,
};

function fromPage(page: string): SenderLike {
  return { id: EXTENSION_ID, origin: ORIGIN, url: `${ORIGIN}/${page}.html` };
}

/** Message ou réponse tels que transportés par chrome.runtime : en JSON. */
function overTheWire(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value)) as unknown;
}

interface RouterFixture extends VaultFixture {
  readonly route: Router;
  readonly scheduler: FakeLockScheduler;
  readonly activity: MemoryActivityStore;
  readonly settings: MemorySettingsRepository;
  /** Client d'une page, branché sur le routeur à travers JSON, comme dans le navigateur. */
  readonly client: (page: ExtensionPage) => VaultClient;
}

/** Vrai coffre et vrai verrouillage automatique, sur des ports en mémoire et une horloge commune. */
function routerFixture(overrides: Parameters<typeof vaultFixture>[0] = {}): RouterFixture {
  const vault = vaultFixture(overrides);
  const scheduler = new FakeLockScheduler();
  const activity = new MemoryActivityStore();
  const settings = new MemorySettingsRepository();
  const autoLock = new AutoLock({ vault: vault.service, scheduler, activity, settings, clock: vault.clock });
  // Effacement du presse-papiers (ADR-0013) : sans objet ici, testé à part (router-clipboard.test.ts).
  const clipboard = { onCopied: () => Promise.resolve() };
  const route = createRouter({ vault: vault.service, autoLock, clipboard, extensionId: EXTENSION_ID });
  const client = (page: ExtensionPage): VaultClient =>
    createVaultClient(async (message) => {
      const reply = await route(overTheWire(message), fromPage(page));
      const transported = overTheWire(reply);
      assert.deepEqual(transported, reply, 'La réponse doit traverser JSON sans altération.');
      return transported;
    });
  return { ...vault, route, scheduler, activity, settings, client };
}

async function expectedCode(dto: ImportedAccountDto, nowMs: number): Promise<TotpCode> {
  const { secret, algorithm, digits, periodSeconds } = dto;
  const parameters = expectOk(createTotpParameters({ secret: Buffer.from(secret, 'base64'), algorithm, digits, periodSeconds }));
  return generateTotp(parameters, nowMs);
}

async function createdVault(): Promise<RouterFixture> {
  const fixture = routerFixture();
  expectOk(await fixture.client('onboarding')({ kind: 'vault/create', passphrase: PASSPHRASE }));
  return fixture;
}

describe('routeur du service worker : expéditeurs', () => {
  it('refuse une autre extension, une page web ou un script de contenu, avant même de lire le message', async () => {
    const { route, vaults } = routerFixture();
    const strangers: readonly SenderLike[] = [
      { id: 'ponmlkjihgfedcbaponmlkjihgfedcba', origin: 'chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba', url: 'chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba/popup.html' },
      { origin: 'https://example.com', url: 'https://example.com/' },
      { id: EXTENSION_ID, origin: 'https://example.com', url: 'https://example.com/' },
      {},
    ];
    for (const sender of strangers) {
      assert.deepEqual(await route({ kind: 'vault/create', passphrase: PASSPHRASE }, sender), { ok: false, error: 'expediteur-refuse' });
      assert.deepEqual(await route('n\'importe quoi', sender), { ok: false, error: 'expediteur-refuse' });
    }
    assert.equal(vaults.stored, undefined);
  });

  it('refuse un message mal formé venu d\'une page de l\'extension', async () => {
    const { route } = routerFixture();
    for (const message of [undefined, null, 'vault/status', { kind: 'vault/status', extra: 1 }, { kind: 'codes/list' }, { kind: 'inconnu' }]) {
      assert.deepEqual(await route(message, fromPage('popup')), REFUSED, JSON.stringify(message));
    }
  });

  it('refuse à une page une action qui ne lui est pas permise, sans toucher au coffre', async () => {
    const { client, route, vaults } = routerFixture();
    assert.deepEqual(await client('popup')({ kind: 'vault/create', passphrase: PASSPHRASE }), { ok: false, error: 'page-non-autorisee' });
    assert.deepEqual(await client('import')({ kind: 'vault/create', passphrase: PASSPHRASE }), { ok: false, error: 'page-non-autorisee' });
    assert.deepEqual(await client('popup')({ kind: 'vault/erase' }), { ok: false, error: 'page-non-autorisee' });
    assert.deepEqual(await client('onboarding')({ kind: 'codes/list', trigger: 'user' }), { ok: false, error: 'page-non-autorisee' });
    assert.deepEqual(await route({ kind: 'vault/status' }, fromPage('background')), { ok: false, error: 'page-non-autorisee' });
    assert.equal(vaults.stored, undefined);
  });
});

describe('routeur du service worker : parcours', () => {
  it('crée, importe, affiche, supprime, verrouille, déverrouille, change la phrase de passe puis efface', async () => {
    const { client, clock, scheduler } = routerFixture();
    const onboarding = client('onboarding');
    const importPage = client('import');
    const popup = client('popup');
    const options = client('options');

    assert.deepEqual(await onboarding({ kind: 'vault/status' }), { ok: true, value: { state: 'absent' } });
    assert.deepEqual(await onboarding({ kind: 'vault/create', passphrase: PASSPHRASE }), { ok: true, value: null });
    assert.deepEqual(await popup({ kind: 'vault/status' }), { ok: true, value: { state: 'deverrouille' } });

    assert.deepEqual(await importPage({ kind: 'accounts/import', accounts: [ALICE, BOB] }), { ok: true, value: { added: 2, duplicates: 0 } });
    assert.deepEqual(await importPage({ kind: 'accounts/import', accounts: [ALICE] }), { ok: true, value: { added: 0, duplicates: 1 } });

    const codes = expectOk(await popup({ kind: 'codes/list', trigger: 'user' }));
    assert.deepEqual(
      codes.map(({ issuer, account, code, validFromMs, expiresAtMs }) => ({ issuer, account, code, validFromMs, expiresAtMs })),
      [
        { issuer: ALICE.issuer, account: ALICE.account, ...(await expectedCode(ALICE, clock.now())) },
        { issuer: BOB.issuer, account: BOB.account, ...(await expectedCode(BOB, clock.now())) },
      ],
    );
    assert.equal(JSON.stringify(codes).includes(ALICE.secret), false, 'Aucun secret ne sort du service worker.');

    const [first] = codes;
    assert.ok(first);
    assert.deepEqual(await popup({ kind: 'accounts/delete', id: first.id }), { ok: true, value: null });
    assert.deepEqual(await popup({ kind: 'accounts/delete', id: first.id }), { ok: false, error: 'compte-introuvable' });
    assert.deepEqual(expectOk(await popup({ kind: 'codes/list', trigger: 'user' })).map(({ issuer }) => issuer), [BOB.issuer]);

    assert.deepEqual(await popup({ kind: 'vault/lock' }), { ok: true, value: null });
    assert.equal(scheduler.scheduledAt, undefined, 'Coffre verrouillé : plus d\'alarme.');
    assert.deepEqual(await popup({ kind: 'vault/status' }), { ok: true, value: { state: 'verrouille', nextAttemptAtMs: 0 } });
    assert.deepEqual(await popup({ kind: 'codes/list', trigger: 'user' }), { ok: false, error: 'coffre-verrouille' });
    assert.deepEqual(await popup({ kind: 'vault/unlock', passphrase: 'mauvaise phrase de passe' }), { ok: false, error: 'phrase-incorrecte' });
    assert.deepEqual(await popup({ kind: 'vault/unlock', passphrase: PASSPHRASE }), { ok: true, value: null });

    assert.deepEqual(await options({ kind: 'vault/change-passphrase', current: PASSPHRASE, next: NEW_PASSPHRASE }), { ok: true, value: null });
    assert.deepEqual(await options({ kind: 'vault/lock' }), { ok: true, value: null });
    assert.deepEqual(await popup({ kind: 'vault/unlock', passphrase: PASSPHRASE }), { ok: false, error: 'phrase-incorrecte' });
    assert.deepEqual(await popup({ kind: 'vault/unlock', passphrase: NEW_PASSPHRASE }), { ok: true, value: null });

    assert.deepEqual(await options({ kind: 'vault/erase' }), { ok: true, value: null });
    assert.deepEqual(await options({ kind: 'vault/status' }), { ok: true, value: { state: 'absent' } });
    assert.equal(scheduler.scheduledAt, undefined, 'Coffre effacé : plus d\'alarme.');
  });

  it('lit et modifie les réglages depuis la page d\'options', async () => {
    const { client, settings } = routerFixture();
    const options = client('options');
    assert.deepEqual(await options({ kind: 'settings/get' }), { ok: true, value: { inactivityMinutes: 5 } });
    assert.deepEqual(await options({ kind: 'settings/update', settings: { inactivityMinutes: 15 } }), { ok: true, value: { inactivityMinutes: 15 } });
    assert.deepEqual(await options({ kind: 'settings/get' }), { ok: true, value: { inactivityMinutes: 15 } });
    assert.deepEqual(await options({ kind: 'settings/update', settings: { inactivityMinutes: 61 } }), { ok: false, error: 'delai-invalide' });
    assert.deepEqual(settings.stored, { inactivityMinutes: 15 });
  });

  it('fait repasser chaque compte importé par les règles du domaine, sans rien écrire en cas de refus', async () => {
    const { client, vaults } = await createdVault();
    const importPage = client('import');
    const saves = vaults.saves;
    assert.deepEqual(await importPage({ kind: 'accounts/import', accounts: [ALICE, { ...BOB, algorithm: 'MD5' }] }), REFUSED);
    assert.deepEqual(await importPage({ kind: 'accounts/import', accounts: [{ ...ALICE, periodSeconds: 0 }] }), REFUSED);
    assert.equal(vaults.saves, saves);

    const control = String.fromCodePoint(0x07);
    const bidi = String.fromCodePoint(0x202e);
    expectOk(await importPage({ kind: 'accounts/import', accounts: [{ ...ALICE, issuer: `Exe${control}mple${bidi}`, account: `alice${bidi}` }] }));
    const [code] = expectOk(await client('popup')({ kind: 'codes/list', trigger: 'user' }));
    assert.deepEqual([code?.issuer, code?.account], ['Exemple', 'alice'], 'Les libellés sont nettoyés par le coffre.');
  });
});

describe('routeur du service worker : verrouillage automatique', () => {
  it('ne repousse l\'échéance que pour une action réussie de l\'utilisateur', async () => {
    const { client, clock, activity, scheduler } = await createdVault();
    const popup = client('popup');
    const createdAt = clock.now();
    assert.equal(activity.stored, createdAt);
    assert.equal(scheduler.scheduledAt, createdAt + 5 * MINUTE);

    clock.advance(MINUTE);
    expectOk(await popup({ kind: 'vault/status' }));
    expectOk(await popup({ kind: 'codes/list', trigger: 'tick' }));
    assert.deepEqual(await client('options')({ kind: 'settings/update', settings: { inactivityMinutes: 0 } }), { ok: false, error: 'delai-invalide' });
    assert.deepEqual(await popup({ kind: 'accounts/delete', id: '0123456789abcdef0123456789abcdef' }), { ok: false, error: 'compte-introuvable' });
    assert.equal(activity.stored, createdAt, 'Consultation, rafraîchissement et échecs ne repoussent rien.');

    expectOk(await popup({ kind: 'codes/list', trigger: 'user' }));
    assert.equal(activity.stored, clock.now());
    assert.equal(scheduler.scheduledAt, clock.now() + 5 * MINUTE);
  });

  it('ne compte pas un déverrouillage manqué comme une activité', async () => {
    const { client, clock, activity } = await createdVault();
    const popup = client('popup');
    expectOk(await popup({ kind: 'vault/lock' }));
    const before = activity.stored;
    clock.advance(MINUTE);
    assert.deepEqual(await popup({ kind: 'vault/unlock', passphrase: 'mauvaise phrase de passe' }), { ok: false, error: 'phrase-incorrecte' });
    assert.equal(activity.stored, before);
    expectOk(await popup({ kind: 'vault/unlock', passphrase: PASSPHRASE }));
    assert.equal(activity.stored, clock.now());
  });

  it('applique aussitôt un nouveau délai à l\'échéance en cours', async () => {
    const { client, clock, scheduler } = await createdVault();
    clock.advance(MINUTE);
    expectOk(await client('options')({ kind: 'settings/update', settings: { inactivityMinutes: 30 } }));
    assert.equal(scheduler.scheduledAt, clock.now() + 30 * MINUTE);
  });
});

describe('routeur du service worker : défauts inattendus', () => {
  it('répond `erreur-interne`, sans aucun détail, quand le stockage fait défaut', async () => {
    const failing: VaultRepository = {
      load: () => Promise.reject(new Error('stockage indisponible : détail confidentiel')),
      save: () => Promise.reject(new Error('stockage indisponible')),
      remove: () => Promise.reject(new Error('stockage indisponible')),
    };
    const { client } = routerFixture({ vaults: failing });
    assert.deepEqual(await client('popup')({ kind: 'vault/status' }), { ok: false, error: 'erreur-interne' });
    assert.deepEqual(await client('onboarding')({ kind: 'vault/create', passphrase: PASSPHRASE }), { ok: false, error: 'erreur-interne' });
  });
});
