/**
 * Durcissement de la v1.0 de bout en bout (phase 7, ADR-0013). Dans chaque navigateur installé : effacement du
 * presse-papiers 30 s après une copie par un document hors écran, option désactivable, icônes servies par
 * l'extension. Les comptes de test sont créés par la messagerie : les parcours de l'interface ont leurs propres tests.
 * Prérequis : dist/ à jour (« npm run test:e2e » reconstruit avant de lancer les tests).
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CLIPBOARD_ALARM } from '../../src/infrastructure/chrome-clipboard.ts';
import { expectOk } from '../unit/support/result.ts';
import { ALICE } from './support/accounts.ts';
import {
  extensionServiceWorker,
  installedBrowsers,
  launchWithExtension,
  temporaryProfile,
  type ExtensionSession,
  type TemporaryProfile,
} from './support/browsers.ts';
import { ALARM_TOLERANCE_MS, extensionPageUrl, withExtensionPage } from './support/extension-pages.ts';
import { referenceCodesBetween } from './support/totp-oracle.ts';
import { clipboardText, waitForAccountCount, waitForText, withPage } from './support/ui-pages.ts';

const DIST = path.resolve(import.meta.dirname, '..', '..', 'dist');
const PASSPHRASE = 'cheval correct pile agrafe';
const CLEAR_DELAY_MS = 30_000;
/** L'alarme tombe 30 s après la copie, à la granularité près de chrome.alarms ; large marge pour un navigateur chargé. */
const CLEAR_TIMEOUT_MS = 60_000;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

async function clipboardAlarm(session: ExtensionSession): Promise<chrome.alarms.Alarm | undefined> {
  const worker = await extensionServiceWorker(session.browser, session.extensionId);
  return worker.evaluate((name) => chrome.alarms.get(name), CLIPBOARD_ALARM);
}

async function offscreenDocuments(session: ExtensionSession): Promise<number> {
  const worker = await extensionServiceWorker(session.browser, session.extensionId);
  return worker.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length);
}

async function manifestIcons(): Promise<readonly string[]> {
  const manifest: unknown = JSON.parse(await readFile(path.join(DIST, 'manifest.json'), 'utf8'));
  const icons: unknown = typeof manifest === 'object' && manifest !== null ? Reflect.get(manifest, 'icons') : undefined;
  if (typeof icons !== 'object' || icons === null) {
    assert.fail('Le manifest ne déclare aucune icône');
  }
  return Object.values(icons).filter((icon): icon is string => typeof icon === 'string');
}

const browsers = await installedBrowsers();

for (const target of browsers) {
  describe(`${target.label} : durcissement de la v1.0`, () => {
    let profile: TemporaryProfile | undefined;
    let session: ExtensionSession | undefined;
    const errors: string[] = [];

    const current = (): ExtensionSession => {
      if (session === undefined) {
        throw new Error('Navigateur non lancé');
      }
      return session;
    };

    before(async () => {
      profile = await temporaryProfile(target);
      session = await launchWithExtension(target, DIST, { profileDir: profile.dir });
      const launched = session;
      await launched.browser.waitForTarget((candidate) => candidate.url() === extensionPageUrl(launched, 'onboarding'), { timeout: 15_000 });
      await launched.browser.setPermission(
        `chrome-extension://${launched.extensionId}`,
        { permission: { name: 'clipboard-read' }, state: 'granted' },
        { permission: { name: 'clipboard-write' }, state: 'granted' },
      );
      await withExtensionPage(launched, 'onboarding', async ({ client }) => {
        expectOk(await client({ kind: 'vault/create', passphrase: PASSPHRASE }));
      });
      await withExtensionPage(launched, 'import', async ({ client }) => {
        expectOk(await client({ kind: 'accounts/import', accounts: [ALICE] }));
      });
    });

    after(async () => {
      try {
        await session?.close();
      } finally {
        await profile?.remove();
      }
    });

    it('vide le presse-papiers 30 s après une copie, puis referme le document hors écran', async () => {
      await withPage(current(), 'popup', errors, async (popup) => {
        await popup.bringToFront();
        await waitForAccountCount(popup, 1);
        const copiedFrom = Date.now();
        await popup.click('.account__copy');
        await waitForText(popup, '.notice--succes', 'Code de Exemple (alice@example.com) copié.');
        assert.ok(referenceCodesBetween(ALICE, copiedFrom - 2_000, Date.now()).has(await clipboardText(popup)), 'Le code copié est le bon.');
        const alarm = await clipboardAlarm(current());
        assert.ok(alarm, 'Alarme de l\'effacement absente');
        assert.ok(
          alarm.scheduledTime >= copiedFrom + CLEAR_DELAY_MS - ALARM_TOLERANCE_MS && alarm.scheduledTime <= Date.now() + CLEAR_DELAY_MS + ALARM_TOLERANCE_MS,
          `Échéance inattendue : ${String(alarm.scheduledTime - copiedFrom)} ms après la copie`,
        );
        await popup.waitForFunction(async () => (await navigator.clipboard.readText()) === '', { timeout: CLEAR_TIMEOUT_MS, polling: 1_000 });
        assert.ok(Date.now() - copiedFrom >= CLEAR_DELAY_MS - ALARM_TOLERANCE_MS, 'Le presse-papiers ne doit pas être vidé avant l\'échéance.');
        assert.equal(await offscreenDocuments(current()), 0, 'Le document hors écran doit être refermé.');
      });
    });

    it('ne programme aucun effacement quand l\'option est désactivée', async () => {
      await withPage(current(), 'options', errors, async (options) => {
        await options.bringToFront();
        await options.waitForSelector('#effacement-presse-papiers');
        assert.equal(await options.$eval('#effacement-presse-papiers', (box) => box instanceof HTMLInputElement && box.checked), true, 'Option active par défaut.');
        await options.click('#effacement-presse-papiers');
        await waitForText(options, '.notice--succes', 'Réglage enregistré.');
      });
      await withPage(current(), 'popup', errors, async (popup) => {
        await popup.bringToFront();
        await waitForAccountCount(popup, 1);
        await popup.click('.account__copy');
        await waitForText(popup, '.notice--succes', 'Code de Exemple (alice@example.com) copié.');
        // Le message part juste après la copie : une seconde suffit pour qu'une alarme programmée à tort existe.
        await delay(1_000);
        assert.equal(await clipboardAlarm(current()), undefined);
      });
    });

    it('sert chaque icône du manifest, en PNG, depuis l\'extension', async () => {
      const icons = await manifestIcons();
      assert.deepEqual([...icons].sort(), ['icons/128.png', 'icons/16.png', 'icons/32.png', 'icons/48.png']);
      await withExtensionPage(current(), 'popup', async ({ page }) => {
        for (const icon of icons) {
          const served = await page.evaluate(async (url) => {
            const response = await fetch(url);
            const bytes = new Uint8Array(await response.arrayBuffer());
            return { status: response.status, type: response.headers.get('content-type'), head: Array.from(bytes.subarray(0, 8)) };
          }, `chrome-extension://${current().extensionId}/${icon}`);
          assert.deepEqual(served, { status: 200, type: 'image/png', head: PNG_SIGNATURE }, icon);
        }
      });
    });

    it('n\'a relevé aucune erreur dans les pages', () => {
      assert.deepEqual(errors, []);
    });
  });
}
