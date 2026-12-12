/**
 * Sauvegarde chiffrée de bout en bout (phase 8a, ADR-0014). Dans chaque navigateur installé, trois profils : une
 * source exporte son coffre depuis les options ; un navigateur neuf refuse les mauvais fichiers et la mauvaise phrase
 * de passe, puis restaure la sauvegarde depuis l'accueil ; un coffre existant y fusionne la sauvegarde. Les coffres de
 * départ sont remplis par la messagerie : seuls les parcours de la sauvegarde passent par l'interface.
 * Prérequis : dist/ à jour (« npm run test:e2e » reconstruit avant de lancer les tests).
 */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { CDPSession, Page } from 'puppeteer-core';
import { encodeBase32 } from '../../src/core/otp/base32.ts';
import { parseBackup } from '../../src/core/vault/backup.ts';
import type { ImportedAccountDto } from '../../src/messaging/protocol.ts';
import { expectOk } from '../unit/support/result.ts';
import { ACCOUNTS, ALICE } from './support/accounts.ts';
import { installedBrowsers, launchWithExtension, type BrowserTarget, type ExtensionSession } from './support/browsers.ts';
import { extensionPageUrl, messagesFrom, withExtensionPage } from './support/extension-pages.ts';
import { assertShownCodes, waitForAccountCount, withPage } from './support/ui-pages.ts';

const DIST = path.resolve(import.meta.dirname, '..', '..', 'dist');
const PASSPHRASE = 'cheval correct pile agrafe';
const OTHER_PASSPHRASE = 'la phrase de passe du coffre existant';
/** Une restauration fait deux dérivations Argon2id : large marge pour un navigateur chargé. */
const DERIVATION_TIMEOUT_MS = 40_000;
const DOWNLOAD_TIMEOUT_MS = 15_000;

/** Source, navigateur neuf ou coffre existant : un profil temporaire, supprimé à la fermeture. */
async function launch(target: BrowserTarget): Promise<ExtensionSession> {
  const session = await launchWithExtension(target, DIST);
  // L'accueil s'ouvre à l'installation : l'attendre évite qu'il prenne le premier plan pendant un test.
  await session.browser.waitForTarget((candidate) => candidate.url() === extensionPageUrl(session, 'onboarding'), { timeout: 15_000 });
  return session;
}

async function fillVault(session: ExtensionSession, passphrase: string, accounts: readonly ImportedAccountDto[]): Promise<void> {
  await withExtensionPage(session, 'onboarding', async ({ client }) => {
    expectOk(await client({ kind: 'vault/create', passphrase }));
  });
  await withExtensionPage(session, 'import', async ({ client }) => {
    expectOk(await client({ kind: 'accounts/import', accounts }));
  });
}

/** Nom du prochain fichier téléchargé, une fois le téléchargement terminé. */
function nextDownload(cdp: CDPSession): Promise<string> {
  return new Promise((resolve, reject) => {
    let fileName: string | undefined;
    const timer = setTimeout(() => {
      reject(new Error('Aucun téléchargement terminé'));
    }, DOWNLOAD_TIMEOUT_MS);
    cdp.on('Browser.downloadWillBegin', (event) => {
      fileName = event.suggestedFilename;
    });
    cdp.on('Browser.downloadProgress', (event) => {
      if (event.state === 'completed' && fileName !== undefined) {
        clearTimeout(timer);
        resolve(fileName);
      } else if (event.state === 'canceled') {
        clearTimeout(timer);
        reject(new Error('Téléchargement annulé'));
      }
    });
  });
}

async function waitForNotice(page: Page, tone: 'succes' | 'erreur', text: string): Promise<void> {
  await page.waitForFunction(
    (selector, expected) => Array.from(document.querySelectorAll(selector)).some((notice) => notice.textContent === expected),
    { timeout: DERIVATION_TIMEOUT_MS },
    `.notice--${tone}`,
    text,
  );
}

/** Préfixe des champs des deux formulaires d'import d'une sauvegarde : accueil et options. */
type BackupForm = 'restauration' | 'import-sauvegarde';

/** Choisit le fichier, tape la phrase de passe et envoie le formulaire. */
async function submitBackup(page: Page, prefix: BackupForm, file: string, passphrase: string): Promise<void> {
  const input = await page.waitForSelector(`input#${prefix}-fichier` as const);
  if (input === null) {
    assert.fail(`Champ #${prefix}-fichier absent`);
  }
  await input.uploadFile(file);
  await page.type(`#${prefix}-phrase`, passphrase);
  await page.click(`form[aria-labelledby="${prefix}-titre"] button[type="submit"]`);
}

/**
 * Valeurs qu'une fuite ferait apparaître dans le fichier : secrets sous toutes leurs formes, libellés. Un libellé
 * court est cherché entre guillemets : seul, il pourrait apparaître par hasard dans du base64.
 */
function plaintextValues(accounts: readonly ImportedAccountDto[]): string[] {
  return accounts.flatMap(({ issuer, account, secret }) => {
    const bytes = Buffer.from(secret, 'base64');
    const labels = [issuer, account].flatMap((label) => (label.length >= 6 ? [label, JSON.stringify(label)] : [JSON.stringify(label)]));
    return [secret, bytes.toString('latin1'), bytes.toString('hex'), encodeBase32(bytes), ...labels];
  });
}

/** Copie de la sauvegarde dont un bit du contenu chiffré est inversé : le fichier reste bien formé. */
function tamperedBackup(text: string): string {
  const backup = JSON.parse(text) as { vault: { payload: { ciphertext: string } } };
  const ciphertext = Buffer.from(backup.vault.payload.ciphertext, 'base64');
  ciphertext[0] = (ciphertext[0] ?? 0) ^ 1;
  backup.vault.payload.ciphertext = ciphertext.toString('base64');
  return `${JSON.stringify(backup, null, 2)}\n`;
}

const browsers = await installedBrowsers();

for (const target of browsers) {
  describe(`${target.label} : sauvegarde chiffrée`, () => {
    const sessions: ExtensionSession[] = [];
    const errors: string[] = [];
    let downloads = '';
    let backupFile = '';
    let freshSession: ExtensionSession | undefined;

    const started = async (): Promise<ExtensionSession> => {
      const session = await launch(target);
      sessions.push(session);
      return session;
    };

    before(async () => {
      downloads = await mkdtemp(path.join(os.tmpdir(), `otp-vault-e2e-${target.id}-telechargements-`));
    });

    after(async () => {
      try {
        for (const session of sessions) {
          await session.close();
        }
      } finally {
        await rm(downloads, { recursive: true, force: true });
      }
    });

    it('exporte depuis les options un fichier chiffré, sans aucun secret ni libellé en clair', async () => {
      const source = await started();
      await fillVault(source, PASSPHRASE, ACCOUNTS);
      const cdp = await source.browser.target().createCDPSession();
      await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, eventsEnabled: true });
      let fileName = '';
      await withPage(source, 'options', errors, async (page) => {
        await page.bringToFront();
        const downloaded = nextDownload(cdp);
        await page.locator('::-p-text("Exporter une sauvegarde")').click();
        fileName = await downloaded;
        await waitForNotice(page, 'succes', `Sauvegarde téléchargée : ${fileName}.`);
      });
      await cdp.detach();
      assert.match(fileName, /^otp-vault-sauvegarde-\d{4}-\d{2}-\d{2}\.json$/u);
      backupFile = path.join(downloads, fileName);
      const text = await readFile(backupFile, 'utf8');
      expectOk(parseBackup(JSON.parse(text) as unknown));
      for (const value of plaintextValues(ACCOUNTS)) {
        assert.equal(text.includes(value), false, `« ${value} » ne doit pas apparaître dans la sauvegarde`);
      }
    });

    it('refuse sur un navigateur neuf un fichier étranger, un fichier modifié et une mauvaise phrase de passe, sans rien créer', async () => {
      freshSession = await started();
      const foreign = path.join(downloads, 'pas-une-sauvegarde.json');
      await writeFile(foreign, '{"bonjour":"le monde"}\n');
      const tampered = path.join(downloads, 'sauvegarde-modifiee.json');
      await writeFile(tampered, tamperedBackup(await readFile(backupFile, 'utf8')));
      await withPage(freshSession, 'onboarding', errors, async (page) => {
        await page.bringToFront();
        await page.locator('::-p-text("Restaurer une sauvegarde")').click();
        const attempts: readonly [string, string, string][] = [
          [foreign, PASSPHRASE, 'Ce fichier n\'est pas une sauvegarde d\'OTP Vault, ou il est incomplet.'],
          [tampered, PASSPHRASE, 'Cette sauvegarde est endommagée ou a été modifiée : elle ne peut pas être ouverte.'],
          [backupFile, 'une mauvaise phrase de passe', 'Phrase de passe incorrecte : c\'est celle du coffre au moment de l\'export.'],
        ];
        for (const [file, passphrase, message] of attempts) {
          await submitBackup(page, 'restauration', file, passphrase);
          await waitForNotice(page, 'erreur', message);
          assert.equal(await page.$eval('#restauration-phrase', (input) => input instanceof HTMLInputElement && input.value), '', 'phrase de passe effacée');
        }
        assert.deepEqual(await messagesFrom(page).client({ kind: 'vault/status' }), { ok: true, value: { state: 'absent' } });
      });
    });

    it('restaure le fichier depuis l\'accueil : la popup affiche les mêmes comptes, aux codes justes', async () => {
      const fresh = freshSession;
      if (fresh === undefined) {
        assert.fail('Navigateur neuf non lancé');
      }
      await withPage(fresh, 'onboarding', errors, async (page) => {
        await page.bringToFront();
        await page.locator('::-p-text("Restaurer une sauvegarde")').click();
        await submitBackup(page, 'restauration', backupFile, PASSPHRASE);
        await page.waitForSelector('#coffre-restaure', { timeout: DERIVATION_TIMEOUT_MS });
        await waitForNotice(page, 'succes', 'Votre coffre est restauré et déverrouillé.');
        await page.waitForSelector('::-p-text("2 comptes ajoutés.")');
      });
      await withPage(fresh, 'popup', errors, async (page) => {
        await page.bringToFront();
        await waitForAccountCount(page, ACCOUNTS.length);
        await assertShownCodes(page, ACCOUNTS);
      });
      await withExtensionPage(fresh, 'popup', async ({ client }) => {
        expectOk(await client({ kind: 'vault/lock' }));
        assert.deepEqual(await client({ kind: 'vault/unlock', passphrase: PASSPHRASE }), { ok: true, value: null });
      });
    });

    it('fusionne le fichier dans un coffre existant : comptes nouveaux ajoutés, doublons comptés, phrase du coffre gardée', async () => {
      const existing = await started();
      await fillVault(existing, OTHER_PASSPHRASE, [ALICE]);
      await withPage(existing, 'options', errors, async (page) => {
        await page.bringToFront();
        await submitBackup(page, 'import-sauvegarde', backupFile, PASSPHRASE);
        await waitForNotice(page, 'succes', '1 compte ajouté. 1 compte déjà présent, ignoré.');
        assert.equal(await page.$eval('#import-sauvegarde-phrase', (input) => input instanceof HTMLInputElement && input.value), '');
      });
      await withPage(existing, 'popup', errors, async (page) => {
        await page.bringToFront();
        await waitForAccountCount(page, ACCOUNTS.length);
        await assertShownCodes(page, ACCOUNTS);
      });
      await withExtensionPage(existing, 'popup', async ({ client }) => {
        expectOk(await client({ kind: 'vault/lock' }));
        assert.deepEqual(await client({ kind: 'vault/unlock', passphrase: PASSPHRASE }), { ok: false, error: 'phrase-incorrecte' });
        assert.deepEqual(await client({ kind: 'vault/unlock', passphrase: OTHER_PASSPHRASE }), { ok: true, value: null });
      });
    });

    it('n\'a relevé aucune erreur dans les pages', () => {
      assert.deepEqual(errors, []);
    });
  });
}
