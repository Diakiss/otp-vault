/**
 * Rappel de sauvegarde de bout en bout (phase 10, ADR-0016). Dans chaque navigateur installé, un profil dont le coffre
 * est rempli par la messagerie : la popup et les options signalent l'absence de sauvegarde, l'export depuis les options
 * la met à jour, puis un import, une suppression ou un nouvel import par l'assistant la rendent périmée.
 * Prérequis : dist/ à jour (« npm run test:e2e » reconstruit avant de lancer les tests).
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, describe, it } from 'node:test';
import type { CDPSession, Page } from 'puppeteer-core';
import { exportDate } from '../../src/ui/components/backup-reminder-view.ts';
import { expectOk } from '../unit/support/result.ts';
import { ACCOUNTS } from './support/accounts.ts';
import { installedBrowsers, launchWithExtension, type ExtensionSession } from './support/browsers.ts';
import { extensionPageUrl, withExtensionPage } from './support/extension-pages.ts';
import { LATE, LATE_OTPAUTH, reference } from './support/import-fixtures.ts';
import { waitForAccountCount, waitForText, withPage } from './support/ui-pages.ts';

const DIST = path.resolve(import.meta.dirname, '..', '..', 'dist');
const PASSPHRASE = 'cheval correct pile agrafe';
/** Le rappel arrive après la liste : ce délai laisse à l'état de la sauvegarde le temps d'être lu. */
const STATUS_READ_MS = 1_000;
const MESSAGE_TIMEOUT_MS = 10_000;
const REMINDER = '.popup__reminder .notice--attention';
const EXPORT_SECTION = 'section[aria-labelledby="export-titre"]';
const NONE_IN_POPUP = 'Aucune sauvegarde de vos comptes.';
const OUTDATED_IN_POPUP = 'Comptes modifiés depuis la dernière sauvegarde.';
const NONE_IN_OPTIONS = 'Aucune sauvegarde de ce coffre n\'a encore été exportée.';

async function waitForReminder(page: Page, accounts: number, text: string): Promise<void> {
  await waitForAccountCount(page, accounts);
  await waitForText(page, REMINDER, text);
}

async function assertNoReminder(page: Page, accounts: number): Promise<void> {
  await waitForAccountCount(page, accounts);
  await delay(STATUS_READ_MS);
  assert.equal(await page.$('.popup__reminder'), null, 'aucun rappel quand la sauvegarde est à jour');
}

/** Exporte depuis les options, puis attend la ligne qui dit la sauvegarde à jour. */
async function exportFromOptions(page: Page): Promise<number> {
  await page.bringToFront();
  const exportedAtMs = Date.now();
  await page.locator('::-p-text("Exporter une sauvegarde")').click();
  await waitForText(page, `${EXPORT_SECTION} p.muted`, `Dernière sauvegarde exportée le ${exportDate(exportedAtMs)} : elle est à jour.`);
  return exportedAtMs;
}

/** Clique un bouton qui ouvre les options, puis ferme l'onglet ouvert. */
async function opensOptions(session: ExtensionSession, page: Page, label: string): Promise<void> {
  const opened = session.browser.waitForTarget((candidate) => candidate.url() === extensionPageUrl(session, 'options'), { timeout: MESSAGE_TIMEOUT_MS });
  await page.locator(`::-p-text("${label}")`).click();
  await (await (await opened).page())?.close();
}

const browsers = await installedBrowsers();

for (const target of browsers) {
  describe(`${target.label} : rappel de sauvegarde`, () => {
    const errors: string[] = [];
    let session: ExtensionSession | undefined;
    let cdp: CDPSession | undefined;
    let downloads = '';
    let exportedAtMs = 0;
    const current = (): ExtensionSession => {
      assert.ok(session !== undefined, 'navigateur non lancé');
      return session;
    };

    before(async () => {
      downloads = await mkdtemp(path.join(os.tmpdir(), `otp-vault-e2e-${target.id}-rappel-`));
      session = await launchWithExtension(target, DIST);
      // Les exports de toute la suite vont dans le dossier temporaire, jamais dans les téléchargements de l'utilisateur.
      cdp = await session.browser.target().createCDPSession();
      await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, eventsEnabled: true });
      // L'accueil s'ouvre à l'installation : l'attendre évite qu'il prenne le premier plan pendant un test.
      await session.browser.waitForTarget((candidate) => candidate.url() === extensionPageUrl(current(), 'onboarding'), { timeout: 15_000 });
      await withExtensionPage(session, 'onboarding', async ({ client }) => {
        expectOk(await client({ kind: 'vault/create', passphrase: PASSPHRASE }));
      });
      await withExtensionPage(session, 'import', async ({ client }) => {
        expectOk(await client({ kind: 'accounts/import', accounts: ACCOUNTS }));
      });
    });

    after(async () => {
      try {
        await cdp?.detach();
        await session?.close();
      } finally {
        await rm(downloads, { recursive: true, force: true });
      }
    });

    it('signale dans la popup et dans les options qu\'aucune sauvegarde n\'a été exportée', async () => {
      await withPage(current(), 'popup', errors, async (page) => {
        await waitForReminder(page, 2, NONE_IN_POPUP);
      });
      await withPage(current(), 'options', errors, async (page) => {
        await waitForText(page, `${EXPORT_SECTION} .notice--attention`, NONE_IN_OPTIONS);
      });
    });

    it('ouvre les options depuis le bouton du rappel', async () => {
      await withPage(current(), 'popup', errors, async (page) => {
        await waitForReminder(page, 2, NONE_IN_POPUP);
        await opensOptions(current(), page, 'Exporter');
      });
    });

    it('tient la sauvegarde pour à jour après l\'export, avec sa date, et retire le rappel', async () => {
      await withPage(current(), 'options', errors, async (page) => {
        await waitForText(page, `${EXPORT_SECTION} .notice--attention`, NONE_IN_OPTIONS);
        exportedAtMs = await exportFromOptions(page);
        assert.equal(await page.$(`${EXPORT_SECTION} .notice--attention`), null);
      });
      await withPage(current(), 'popup', errors, async (page) => {
        await assertNoReminder(page, 2);
      });
    });

    it('rappelle d\'exporter après un import par la messagerie', async () => {
      await withExtensionPage(current(), 'import', async ({ client }) => {
        expectOk(await client({ kind: 'accounts/import', accounts: [reference(LATE)] }));
      });
      await withPage(current(), 'popup', errors, async (page) => {
        await waitForReminder(page, 3, OUTDATED_IN_POPUP);
      });
      await withPage(current(), 'options', errors, async (page) => {
        await waitForText(
          page,
          `${EXPORT_SECTION} .notice--attention`,
          `Le coffre a changé depuis la dernière sauvegarde, exportée le ${exportDate(exportedAtMs)} : exportez-en une nouvelle.`,
        );
      });
    });

    it('relit l\'état quand le nombre de comptes change : une suppression rend la sauvegarde périmée', async () => {
      await withPage(current(), 'options', errors, async (page) => {
        await exportFromOptions(page);
      });
      await withPage(current(), 'popup', errors, async (page) => {
        await assertNoReminder(page, 3);
        await page.click('.account:nth-child(3) .account__footer .button--danger');
        await page.locator('::-p-text("Oui, supprimer")').click();
        await waitForReminder(page, 2, OUTDATED_IN_POPUP);
      });
    });

    it('propose d\'exporter une sauvegarde à la fin d\'un import par l\'assistant', async () => {
      // Le compte importé ensuite ne doit pas déjà être dans le coffre : sinon il compterait comme doublon.
      await withExtensionPage(current(), 'popup', async ({ client }) => {
        const late = expectOk(await client({ kind: 'codes/list', trigger: 'tick' })).find((code) => code.issuer === LATE.issuer);
        if (late !== undefined) {
          expectOk(await client({ kind: 'accounts/delete', id: late.id }));
        }
      });
      await withPage(current(), 'import', errors, async (page) => {
        await page.bringToFront();
        await page.locator('::-p-text("Commencer")').click();
        await page.locator('button[aria-pressed]::-p-text("Lien")').click();
        await page.locator('#liens').fill(LATE_OTPAUTH);
        await page.locator('::-p-text("Lire les liens")').click();
        await page.locator('::-p-text("Voir les comptes lus")').click();
        await page.locator('::-p-text("Importer 1 compte")').click();
        await page.waitForSelector('#fin-titre', { timeout: MESSAGE_TIMEOUT_MS });
        await page.waitForSelector('::-p-text("Exportez une nouvelle sauvegarde : elle contiendra ces comptes.")');
        await opensOptions(current(), page, 'Exporter une sauvegarde');
      });
    });

    it('n\'a relevé aucune erreur dans les pages', () => {
      assert.deepEqual(errors, []);
    });
  });
}
