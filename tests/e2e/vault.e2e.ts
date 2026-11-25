/**
 * Coffre et messagerie de bout en bout (phase 5, ADR-0010). Dans chaque navigateur installé, les pages de
 * l'extension pilotent le vrai service worker : Argon2id, chrome.storage, chrome.alarms. Une extension « attaquante »
 * et un témoin vérifient que seul le code de l'extension joint le service worker ; un redémarrage du navigateur sur
 * le même profil vérifie que le coffre reste présent, mais verrouillé.
 * Prérequis : dist/ à jour (« npm run test:e2e » reconstruit avant de lancer les tests).
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createTotpParameters, type TotpParameters } from '../../src/core/otp/otp-parameters.ts';
import { generateTotp } from '../../src/core/otp/totp.ts';
import type { AccountCode } from '../../src/core/vault/vault-service.ts';
import type { ImportedAccountDto } from '../../src/messaging/protocol.ts';
import { isUnknownArray } from '../../src/shared/guards.ts';
import { expectOk } from '../unit/support/result.ts';
import { ACCOUNTS } from './support/accounts.ts';
import {
  extensionServiceWorker,
  installedBrowsers,
  launchWithExtension,
  temporaryProfile,
  type ExtensionSession,
  type TemporaryProfile,
} from './support/browsers.ts';
import { assertLockAlarm, lockAlarm, withExtensionPage } from './support/extension-pages.ts';

const DIST = path.resolve(import.meta.dirname, '..', '..', 'dist');
const PROBE_EXTENSION = path.join(import.meta.dirname, 'fixtures', 'probe-extension');
const CONTROL_EXTENSION = path.join(import.meta.dirname, 'fixtures', 'control-extension');
const PASSPHRASE = 'cheval correct pile agrafe';
/** Délai laissé au navigateur pour terminer le service worker arrêté. */
const WORKER_STOP_SETTLE_MS = 1_000;

/** Ce qu'expose la page de la sonde (fixtures/probe-extension/probe.js). */
interface ProbeWindow {
  readonly probe: { contact(targetId: string, message: unknown): Promise<unknown> };
}

interface ContactAttempt {
  readonly channel: string;
  readonly reached: boolean;
  readonly detail: string;
}

function isContactAttempt(value: unknown): value is ContactAttempt {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'channel') === 'string' &&
    typeof Reflect.get(value, 'reached') === 'boolean' &&
    typeof Reflect.get(value, 'detail') === 'string'
  );
}

/** Depuis la page de la sonde, tente de joindre `targetId` par sendMessage puis par connect. */
async function contactFromProbe(session: ExtensionSession, probeId: string, targetId: string, message: unknown): Promise<readonly ContactAttempt[]> {
  const page = await session.browser.newPage();
  try {
    await page.goto(`chrome-extension://${probeId}/probe.html`, { waitUntil: 'load' });
    const attempts = await page.evaluate(
      // probe.js définit window.probe : la conversion ne fait que l'exprimer.
      (id, payload) => (window as unknown as ProbeWindow).probe.contact(id, payload),
      targetId,
      message,
    );
    if (!isUnknownArray(attempts) || !attempts.every(isContactAttempt)) {
      assert.fail(`Réponse inattendue de la sonde : ${JSON.stringify(attempts)}`);
    }
    return attempts;
  } finally {
    await page.close();
  }
}

function assertReached(attempts: readonly ContactAttempt[], reached: boolean): void {
  assert.deepEqual(
    attempts.map((attempt) => [attempt.channel, attempt.reached]),
    [
      ['sendMessage', reached],
      ['connect', reached],
    ],
    attempts.map((attempt) => `${attempt.channel} : ${attempt.detail}`).join(' | '),
  );
}

function parametersOf(dto: ImportedAccountDto): TotpParameters {
  const { secret, algorithm, digits, periodSeconds } = dto;
  return expectOk(createTotpParameters({ secret: Buffer.from(secret, 'base64'), algorithm, digits, periodSeconds }));
}

/** Codes calculés par le service worker, comparés à ceux que calcule Node pour la même fenêtre. */
async function assertCodes(codes: readonly AccountCode[]): Promise<void> {
  assert.deepEqual(
    codes.map(({ issuer, account }) => [issuer, account]),
    ACCOUNTS.map(({ issuer, account }) => [issuer, account]),
  );
  for (const [index, dto] of ACCOUNTS.entries()) {
    const actual = codes[index];
    assert.ok(actual);
    const { code, validFromMs, expiresAtMs } = actual;
    assert.deepEqual({ code, validFromMs, expiresAtMs }, await generateTotp(parametersOf(dto), validFromMs));
  }
  const exposed = JSON.stringify(codes);
  assert.ok(ACCOUNTS.every(({ secret }) => !exposed.includes(secret)), 'Aucun secret ne sort du service worker.');
}

const browsers = await installedBrowsers();

for (const target of browsers) {
  describe(`${target.label} : coffre et messagerie`, () => {
    let profile: TemporaryProfile | undefined;
    let session: ExtensionSession | undefined;
    let probeId = '';
    let controlId = '';

    const current = (): ExtensionSession => {
      if (session === undefined) {
        throw new Error('Navigateur non lancé');
      }
      return session;
    };

    before(async () => {
      profile = await temporaryProfile(target);
      session = await launchWithExtension(target, DIST, { profileDir: profile.dir, extraExtensions: [PROBE_EXTENSION, CONTROL_EXTENSION] });
      const [probe, control] = session.extraExtensionIds;
      if (probe === undefined || control === undefined) {
        throw new Error('Extensions de test non installées');
      }
      probeId = probe;
      controlId = control;
    });

    after(async () => {
      try {
        await session?.close();
      } finally {
        await profile?.remove();
      }
    });

    it('crée le coffre depuis la page d\'accueil, puis y importe des comptes', async () => {
      await withExtensionPage(current(), 'onboarding', async ({ client }) => {
        assert.deepEqual(await client({ kind: 'vault/status' }), { ok: true, value: { state: 'absent' } });
        assert.deepEqual(await client({ kind: 'vault/create', passphrase: PASSPHRASE }), { ok: true, value: null });
        assert.deepEqual(await client({ kind: 'vault/status' }), { ok: true, value: { state: 'deverrouille' } });
      });
      await withExtensionPage(current(), 'import', async ({ client }) => {
        assert.deepEqual(await client({ kind: 'accounts/import', accounts: ACCOUNTS }), { ok: true, value: { added: 2, duplicates: 0 } });
      });
    });

    it('donne à la popup le code juste de chaque compte, sans aucun secret', async () => {
      await withExtensionPage(current(), 'popup', async ({ client }) => {
        await assertCodes(expectOk(await client({ kind: 'codes/list', trigger: 'user' })));
      });
    });

    it('refuse à la popup de créer le coffre, et refuse un message mal formé', async () => {
      await withExtensionPage(current(), 'popup', async ({ client, send }) => {
        assert.deepEqual(await client({ kind: 'vault/create', passphrase: PASSPHRASE }), { ok: false, error: 'page-non-autorisee' });
        assert.deepEqual(await send({ kind: 'vault/status', extra: true }), { ok: false, error: 'message-invalide' });
        assert.deepEqual(await send('vault/status'), { ok: false, error: 'message-invalide' });
        assert.deepEqual(await client({ kind: 'vault/status' }), { ok: true, value: { state: 'deverrouille' } });
      });
    });

    it('reste injoignable depuis une autre extension, alors que la même sonde joint le témoin', async () => {
      assertReached(await contactFromProbe(current(), probeId, current().extensionId, { kind: 'vault/erase' }), false);
      assertReached(await contactFromProbe(current(), probeId, controlId, { kind: 'ping' }), true);
      await withExtensionPage(current(), 'popup', async ({ client }) => {
        assert.deepEqual(await client({ kind: 'vault/status' }), { ok: true, value: { state: 'deverrouille' } });
        assert.equal(expectOk(await client({ kind: 'codes/list', trigger: 'tick' })).length, ACCOUNTS.length);
      });
    });

    it('garde le coffre déverrouillé quand le navigateur arrête le service worker', async () => {
      const worker = await extensionServiceWorker(current().browser, current().extensionId);
      await worker.evaluate(() => {
        Reflect.set(globalThis, 'instanceMarquee', true);
      });
      await worker.close();
      await delay(WORKER_STOP_SETTLE_MS);
      await withExtensionPage(current(), 'popup', async ({ client }) => {
        assert.deepEqual(await client({ kind: 'vault/status' }), { ok: true, value: { state: 'deverrouille' } });
        assert.equal(expectOk(await client({ kind: 'codes/list', trigger: 'tick' })).length, ACCOUNTS.length);
      });
      const restarted = await extensionServiceWorker(current().browser, current().extensionId);
      assert.equal(await restarted.evaluate(() => Reflect.get(globalThis, 'instanceMarquee') === true), false, 'Le service worker doit avoir redémarré.');
    });

    it('programme le verrouillage automatique cinq minutes après une action de l\'utilisateur', async () => {
      await withExtensionPage(current(), 'popup', async ({ client }) => {
        const sentAt = Date.now();
        expectOk(await client({ kind: 'codes/list', trigger: 'user' }));
        await assertLockAlarm(current(), sentAt, Date.now());
      });
    });

    it('verrouille, refuse une mauvaise phrase de passe, puis déverrouille et reprogramme l\'alarme', async () => {
      await withExtensionPage(current(), 'popup', async ({ client }) => {
        assert.deepEqual(await client({ kind: 'vault/lock' }), { ok: true, value: null });
        assert.deepEqual(await client({ kind: 'vault/status' }), { ok: true, value: { state: 'verrouille', nextAttemptAtMs: 0 } });
        assert.deepEqual(await client({ kind: 'codes/list', trigger: 'user' }), { ok: false, error: 'coffre-verrouille' });
        assert.equal(await lockAlarm(current()), undefined, 'Coffre verrouillé : plus d\'alarme.');
        assert.deepEqual(await client({ kind: 'vault/unlock', passphrase: 'mauvaise phrase de passe' }), { ok: false, error: 'phrase-incorrecte' });
        assert.equal(await lockAlarm(current()), undefined, 'Un déverrouillage manqué ne programme rien.');
        const unlockSentAt = Date.now();
        assert.deepEqual(await client({ kind: 'vault/unlock', passphrase: PASSPHRASE }), { ok: true, value: null });
        await assertLockAlarm(current(), unlockSentAt, Date.now());
        assert.deepEqual(await client({ kind: 'vault/status' }), { ok: true, value: { state: 'deverrouille' } });
      });
    });

    it('après un redémarrage du navigateur, garde le coffre présent mais verrouillé', async () => {
      if (profile === undefined) {
        throw new Error('Profil absent');
      }
      const firstId = current().extensionId;
      await current().close();
      session = await launchWithExtension(target, DIST, { profileDir: profile.dir });
      assert.equal(current().extensionId, firstId);
      await withExtensionPage(current(), 'popup', async ({ client }) => {
        assert.deepEqual(await client({ kind: 'vault/status' }), { ok: true, value: { state: 'verrouille', nextAttemptAtMs: 0 } });
        assert.deepEqual(await client({ kind: 'codes/list', trigger: 'user' }), { ok: false, error: 'coffre-verrouille' });
        assert.deepEqual(await client({ kind: 'vault/unlock', passphrase: PASSPHRASE }), { ok: true, value: null });
        await assertCodes(expectOk(await client({ kind: 'codes/list', trigger: 'user' })));
      });
    });
  });
}
