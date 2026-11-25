/**
 * Test de fumée de la phase 1 : dans chaque navigateur installé, l'extension construite se charge
 * avec l'ID dérivé de sa clé, son service worker démarre, la popup s'affiche et la CSP s'applique.
 * Prérequis : dist/ à jour (« npm run test:e2e » reconstruit avant de lancer les tests).
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { Page } from 'puppeteer-core';
import { extensionIdFromPublicKey } from '../../scripts/lib/extension-id.ts';
import { extensionServiceWorker, installedBrowsers, launchWithExtension, type ExtensionSession } from './support/browsers.ts';
import { CSP_PROBE, describeThrown, evaluateUnderPageCsp } from './support/csp.ts';

const DIST = path.resolve(import.meta.dirname, '..', '..', 'dist');

async function expectedExtensionId(): Promise<string> {
  const manifest: unknown = JSON.parse(await readFile(path.join(DIST, 'manifest.json'), 'utf8'));
  const key: unknown = typeof manifest === 'object' && manifest !== null ? Reflect.get(manifest, 'key') : undefined;
  if (typeof key !== 'string') {
    throw new Error('dist/manifest.json sans clé : lancer « npm run key:generate » puis « npm run build »');
  }
  return extensionIdFromPublicKey(key);
}

async function openPopup(session: ExtensionSession, errors?: string[]): Promise<Page> {
  const page = await session.browser.newPage();
  if (errors !== undefined) {
    page.on('pageerror', (error) => {
      errors.push(describeThrown(error));
    });
    page.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(message.text());
      }
    });
  }
  await page.goto(`chrome-extension://${session.extensionId}/popup.html`, { waitUntil: 'load' });
  return page;
}

const expectedId = await expectedExtensionId();
const browsers = await installedBrowsers();

for (const target of browsers) {
  describe(`${target.label} : test de fumée`, () => {
    let session: ExtensionSession;

    before(async () => {
      session = await launchWithExtension(target, DIST);
    });

    after(async () => {
      await session.close();
    });

    it('charge l\'extension avec l\'ID dérivé de sa clé (ADR-0004)', () => {
      assert.equal(session.extensionId, expectedId);
    });

    it('démarre le service worker déclaré par le manifest', async () => {
      const worker = await extensionServiceWorker(session.browser, session.extensionId);
      assert.equal(worker.url(), `chrome-extension://${session.extensionId}/service-worker.js`);
    });

    it('affiche la popup sans aucune erreur', async () => {
      const errors: string[] = [];
      const page = await openPopup(session, errors);
      try {
        assert.equal(await page.$eval('h1', (element) => element.textContent), 'OTP Vault');
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    });

    it('applique la CSP et Trusted Types dans la popup (ADR-0001)', async () => {
      const page = await openPopup(session);
      try {
        assert.deepEqual(await evaluateUnderPageCsp(page, CSP_PROBE), {
          eval: 'bloqué',
          newFunction: 'bloqué',
          innerHTML: 'bloqué',
        });
      } finally {
        await page.close();
      }
    });
  });
}
