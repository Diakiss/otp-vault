/**
 * Assistant d'import de bout en bout (phase 6b, ADR-0012). Dans chaque navigateur installé, tout passe par
 * l'interface, de l'accueil jusqu'aux codes affichés puis au verrouillage. Les QR viennent d'exports synthétiques :
 * collés, importés en images, ou filmés par la caméra simulée de Chrome.
 * Prérequis : dist/ à jour (« npm run test:e2e » reconstruit avant de lancer les tests).
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { Page } from 'puppeteer-core';
import { expectOk } from '../unit/support/result.ts';
import { cameraArgs, installedBrowsers, launchWithExtension, temporaryProfile, type ExtensionSession, type TemporaryProfile } from './support/browsers.ts';
import { CSP_PROBE, evaluateUnderPageCsp } from './support/csp.ts';
import { extensionPageUrl, withExtensionPage } from './support/extension-pages.ts';
import {
  FILMED,
  IMAGED,
  LATE,
  LATE_OTPAUTH,
  PASTED,
  PASTED_EXPORT,
  PASTED_OTPAUTH,
  RECENT,
  RECENT_EXPORT,
  reference,
  UNKNOWN_VERSION_EXPORT,
  writeImportFiles,
} from './support/import-fixtures.ts';
import { assertShownCodes, isDisabled, openPage, waitForAccountCount, waitForText, withPage } from './support/ui-pages.ts';

const DIST = path.resolve(import.meta.dirname, '..', '..', 'dist');
const PASSPHRASE = 'cheval correct pile agrafe';
/** Argon2id (256 Mio) prend environ une seconde : large marge pour une création ou un déverrouillage. */
const DERIVATION_TIMEOUT_MS = 20_000;
const MESSAGE_TIMEOUT_MS = 10_000;
/** Ouverture de la caméra simulée, chargement du lecteur de QR, puis lecture d'une image. */
const CAMERA_TIMEOUT_MS = 30_000;
const READY_TABLE = '.table:not(.table--refused)';
/** Consigne affichée avant puis pendant la lecture (ADR-0012). */
const KEEP_AFTER_EXPORT =
  'À la fin de l\'export, Google Authenticator propose de supprimer les comptes du téléphone : refusez toujours. Le téléphone reste ainsi votre copie de secours.';

/**
 * Exécuté dans la page avant ses propres scripts : garde chaque flux de caméra ouvert, pour vérifier ensuite qu'il est
 * bien arrêté. Ne modifie rien d'autre.
 */
function recordCameraStreams(): void {
  const devices = navigator.mediaDevices;
  const open = devices.getUserMedia.bind(devices);
  const streams: MediaStream[] = [];
  Reflect.set(globalThis, 'fluxDeCamera', streams);
  devices.getUserMedia = async (constraints) => {
    const stream = await open(constraints);
    streams.push(stream);
    return stream;
  };
}

async function waitForMessages(page: Page, expected: readonly string[], timeout = MESSAGE_TIMEOUT_MS): Promise<void> {
  await page.waitForFunction(
    (wanted) => JSON.stringify(Array.from(document.querySelectorAll('.messages li'), (item) => item.textContent)) === wanted,
    { timeout },
    JSON.stringify(expected),
  );
}

async function tableRows(page: Page, table: string): Promise<string[][]> {
  return page.$$eval(`${table} tbody tr`, (rows) => rows.map((row) => Array.from(row.querySelectorAll('td'), (cell) => cell.textContent)));
}

/** Lignes prêtes de l'aperçu, sans la case à cocher : émetteur, compte, algorithme, chiffres, période. */
async function readyRows(page: Page): Promise<string[][]> {
  return (await tableRows(page, READY_TABLE)).map((cells) => cells.slice(1));
}

async function chooseMethod(page: Page, label: 'Caméra' | 'Image' | 'Lien'): Promise<void> {
  await page.locator(`button[aria-pressed]::-p-text("${label}")`).click();
}

async function readLinks(page: Page, links: string): Promise<void> {
  await chooseMethod(page, 'Lien');
  await page.locator('#liens').fill(links);
  await page.locator('::-p-text("Lire les liens")').click();
}

async function openPreview(page: Page): Promise<void> {
  await page.locator('::-p-text("Voir les comptes lus")').click();
  await page.waitForSelector('#apercu-titre');
}

async function waitForImported(page: Page, summary: string): Promise<void> {
  await page.waitForSelector('#fin-titre', { timeout: MESSAGE_TIMEOUT_MS });
  await waitForText(page, '.notice--succes', summary);
}

async function importAgain(page: Page): Promise<void> {
  await page.locator('::-p-text("Importer d\'autres comptes")').click();
  await page.waitForSelector('#lecture-titre');
}

/** Crée le coffre depuis l'accueil, ouvert de lui-même à l'installation, puis ouvre l'assistant d'import. */
async function createVaultAndOpenImport(session: ExtensionSession, errors: string[]): Promise<Page> {
  await session.browser.waitForTarget((candidate) => candidate.url() === extensionPageUrl(session, 'onboarding'), { timeout: 15_000 });
  const opened = await openPage(session, 'onboarding', errors);
  await opened.bringToFront();
  await opened.waitForSelector('#creation-phrase');
  await opened.type('#creation-phrase', PASSPHRASE);
  await opened.type('#creation-confirmation', PASSPHRASE);
  await opened.click('button[type="submit"]');
  await opened.waitForSelector('#coffre-cree', { timeout: DERIVATION_TIMEOUT_MS });
  await opened.locator('::-p-text("Importer des comptes")').click();
  await opened.waitForSelector('::-p-text("Commencer")');
  return opened;
}

const files = await writeImportFiles();
after(async () => {
  await files.remove();
});

const browsers = await installedBrowsers();

for (const target of browsers) {
  describe(`${target.label} : assistant d'import`, () => {
    let profile: TemporaryProfile | undefined;
    let session: ExtensionSession | undefined;
    let importPage: Page | undefined;
    const errors: string[] = [];
    const requests: string[] = [];

    const current = (): ExtensionSession => {
      if (session === undefined) {
        throw new Error('Navigateur non lancé');
      }
      return session;
    };
    const page = (): Page => {
      if (importPage === undefined) {
        throw new Error('Assistant d\'import non ouvert');
      }
      return importPage;
    };
    /**
     * Ramène l'assistant au premier plan : dans un onglet d'arrière-plan, le navigateur suspend le rendu, et Puppeteer
     * attendrait en vain qu'un élément devienne visible pour cliquer dessus.
     */
    const front = async (): Promise<Page> => {
      await page().bringToFront();
      return page();
    };

    before(async () => {
      profile = await temporaryProfile(target);
      session = await launchWithExtension(target, DIST, { profileDir: profile.dir, extraArgs: cameraArgs(files.cameraVideo) });
    });

    after(async () => {
      try {
        await session?.close();
      } finally {
        await profile?.remove();
      }
    });

    it('crée le coffre depuis l\'accueil, puis ouvre l\'assistant d\'import', async () => {
      // L'accueil s'ouvre de lui-même à l'installation : il passe avant la page du test, ouverte ensuite au premier plan.
      await current().browser.waitForTarget((candidate) => candidate.url() === extensionPageUrl(current(), 'onboarding'), { timeout: 15_000 });
      const opened = await openPage(current(), 'onboarding', errors);
      await opened.bringToFront();
      await opened.evaluateOnNewDocument(recordCameraStreams);
      opened.on('request', (request) => {
        requests.push(request.url());
      });
      await opened.waitForSelector('#creation-phrase');
      await opened.type('#creation-phrase', PASSPHRASE);
      await opened.type('#creation-confirmation', PASSPHRASE);
      await opened.click('button[type="submit"]');
      await opened.waitForSelector('#coffre-cree', { timeout: DERIVATION_TIMEOUT_MS });
      await opened.locator('::-p-text("Importer des comptes")').click();
      await opened.waitForSelector('::-p-text("Commencer")');
      assert.equal(opened.url(), extensionPageUrl(current(), 'import'));
      importPage = opened;
    });

    it('importe par collage un export et un lien otpauth://, sans les comptes non importables', async () => {
      await (await front()).locator('::-p-text("Commencer")').click();
      await readLinks(page(), `${PASTED_EXPORT}\n${PASTED_OTPAUTH}`);
      await waitForMessages(page(), ['QR codes de l\'export lus : 1/1.', 'Compte lu.']);
      assert.equal(await page().$eval('#liens', (element) => (element instanceof HTMLTextAreaElement ? element.value : undefined)), '');
      await openPreview(page());
      assert.deepEqual(await readyRows(page()), [
        [PASTED.ready.issuer, PASTED.ready.name, 'SHA-1', '6', '30 s'],
        [PASTED.otpauth.issuer, PASTED.otpauth.name, 'SHA-256', '8', '30 s'],
      ]);
      assert.deepEqual(await tableRows(page(), '.table--refused'), [
        [PASTED.hotp.issuer, PASTED.hotp.name, 'Compte à compteur (HOTP) : non pris en charge.'],
        [PASTED.md5.issuer, PASTED.md5.name, 'Algorithme non pris en charge (MD5, par exemple).'],
      ]);
      await page().locator('::-p-text("Importer 2 comptes")').click();
      await waitForImported(page(), '2 comptes ajoutés.');
    });

    it('refuse un texte qui n\'est pas un lien d\'import', async () => {
      await importAgain(await front());
      await readLinks(page(), 'nimportequoi');
      await waitForMessages(page(), ['Ce n\'est ni un export de Google Authenticator ni un lien otpauth://.']);
    });

    it('importe un export en deux images, en refusant une image sans QR et le QR d\'un autre export', async () => {
      await chooseMethod(await front(), 'Image');
      const input = await page().waitForSelector('input#images');
      assert.ok(input);
      await input.uploadFile(files.firstImage);
      await waitForMessages(page(), ['QR codes de l\'export lus : 1/2.']);
      assert.equal(await isDisabled(page(), '::-p-text("Voir les comptes lus")'), true);
      await input.uploadFile(files.otherExportImage);
      await waitForMessages(page(), ['Ce QR code vient d\'un autre export : importez d\'abord l\'export en cours, ou recommencez.']);
      await input.uploadFile(files.blankImage);
      await waitForMessages(page(), ['Aucun QR code lisible dans sans-qr.png.']);
      await input.uploadFile(files.secondImage);
      await waitForMessages(page(), ['QR codes de l\'export lus : 2/2.']);
      await openPreview(page());
      assert.deepEqual(await readyRows(page()), [
        [IMAGED.first.issuer, IMAGED.first.name, 'SHA-1', '6', '30 s'],
        [IMAGED.second.issuer, IMAGED.second.name, 'SHA-512', '8', '30 s'],
      ]);
      await page().click(`${READY_TABLE} tbody tr:nth-child(2) input[type="checkbox"]`);
      await page().locator('::-p-text("Importer 1 compte")').click();
      await waitForImported(page(), '1 compte ajouté.');
    });

    it('importe un export filmé par la caméra, puis éteint la caméra', async () => {
      await importAgain(await front());
      await page().locator('::-p-text("Allumer la caméra")').click();
      await waitForMessages(page(), ['QR codes de l\'export lus : 1/1.'], CAMERA_TIMEOUT_MS);
      await page().waitForSelector('::-p-text("Caméra éteinte.")');
      const stopped = await page().evaluate(() => {
        const streams: unknown = Reflect.get(globalThis, 'fluxDeCamera');
        return (
          Array.isArray(streams) &&
          streams.length > 0 &&
          streams.every((stream) => stream instanceof MediaStream && stream.getTracks().every((track) => track.readyState === 'ended'))
        );
      });
      assert.equal(stopped, true, 'Chaque piste de la caméra doit être arrêtée.');
      await openPreview(page());
      assert.deepEqual(await readyRows(page()), [[FILMED.issuer, FILMED.name, 'SHA-1', '6', '30 s']]);
      await page().locator('::-p-text("Importer 1 compte")').click();
      await waitForImported(page(), '1 compte ajouté.');
    });

    it('garde les comptes lus quand le coffre se verrouille, puis importe après déverrouillage', async () => {
      await importAgain(await front());
      await readLinks(page(), LATE_OTPAUTH);
      await waitForMessages(page(), ['Compte lu.']);
      await openPreview(page());
      await withExtensionPage(current(), 'options', async ({ client }) => {
        expectOk(await client({ kind: 'vault/lock' }));
      });
      await (await front()).locator('::-p-text("Importer 1 compte")').click();
      await waitForText(
        page(),
        '.notice--erreur',
        'Le coffre est verrouillé : déverrouillez-le depuis l\'icône de l\'extension, puis réessayez. Les comptes lus sont gardés.',
      );
      await withPage(current(), 'popup', errors, async (popup) => {
        await popup.bringToFront();
        await popup.waitForSelector('#phrase');
        await popup.type('#phrase', PASSPHRASE);
        await popup.keyboard.press('Enter');
        await popup.waitForSelector('.account', { timeout: DERIVATION_TIMEOUT_MS });
      });
      await (await front()).locator('::-p-text("Réessayer")').click();
      await waitForImported(page(), '1 compte ajouté.');
    });

    it('affiche dans la popup le code juste de chaque compte importé, puis verrouille', async () => {
      await withPage(current(), 'popup', errors, async (popup) => {
        await popup.bringToFront();
        await waitForAccountCount(popup, 5);
        await assertShownCodes(popup, [reference(PASTED.ready), reference(PASTED.otpauth), reference(IMAGED.first), reference(FILMED), reference(LATE)]);
        await popup.locator('::-p-text("Verrouiller")').click();
        await popup.waitForSelector('#phrase');
      });
    });

    it('ne charge rien hors de l\'extension, sans erreur, avec la CSP et Trusted Types', async () => {
      const origin = `chrome-extension://${current().extensionId}/`;
      assert.ok(
        requests.some((url) => url === `${origin}zxing_reader.wasm`),
        'Le lecteur de QR doit venir de l\'extension elle-même.',
      );
      assert.deepEqual(
        requests.filter((url) => !url.startsWith(origin)),
        [],
      );
      assert.deepEqual(errors, []);
      // Les actions refusées par la sonde s'inscrivent dans la console : cette page-là n'est pas surveillée.
      await withExtensionPage(current(), 'import', async ({ page: probed }) => {
        assert.deepEqual(await evaluateUnderPageCsp(probed, CSP_PROBE), { eval: 'bloqué', newFunction: 'bloqué', innerHTML: 'bloqué' });
      });
    });
  });

  describe(`${target.label} : exports récents de Google Authenticator`, () => {
    let profile: TemporaryProfile | undefined;
    let session: ExtensionSession | undefined;
    const errors: string[] = [];

    before(async () => {
      profile = await temporaryProfile(target);
      session = await launchWithExtension(target, DIST, { profileDir: profile.dir });
    });

    after(async () => {
      try {
        await session?.close();
      } finally {
        await profile?.remove();
      }
    });

    it('rappelle de refuser la suppression, refuse une version inconnue, puis importe un export de version 2', async () => {
      const current = session;
      if (current === undefined) {
        throw new Error('Navigateur non lancé');
      }
      const opened = await createVaultAndOpenImport(current, errors);
      await waitForText(opened, '#garder', 'Ne supprimez rien du téléphone');
      await waitForText(opened, '[aria-labelledby="garder"] p', KEEP_AFTER_EXPORT);
      await opened.locator('::-p-text("Commencer")').click();
      await waitForText(opened, '.notice--attention', KEEP_AFTER_EXPORT);
      await readLinks(opened, UNKNOWN_VERSION_EXPORT);
      await waitForMessages(opened, ['Version d\'export non prise en charge : gardez vos comptes dans Google Authenticator, sans les supprimer.']);
      await readLinks(opened, RECENT_EXPORT);
      await waitForMessages(opened, ['QR codes de l\'export lus : 1/1.']);
      await openPreview(opened);
      assert.deepEqual(await readyRows(opened), [[RECENT.issuer, RECENT.name, 'SHA-1', '6', '30 s']]);
      await opened.locator('::-p-text("Importer 1 compte")').click();
      await waitForImported(opened, '1 compte ajouté.');
      await withPage(current, 'popup', errors, async (popup) => {
        await popup.bringToFront();
        await waitForAccountCount(popup, 1);
        await assertShownCodes(popup, [reference(RECENT)]);
      });
      assert.deepEqual(errors, []);
    });
  });
}
