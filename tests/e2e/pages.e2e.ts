/**
 * Pages du coffre de bout en bout (phase 6a, ADR-0011). Dans chaque navigateur installé, le test utilise les vraies
 * pages comme le ferait l'utilisateur : accueil, popup (ouverte dans un onglet) et options. Les codes affichés sont
 * comparés à un calcul TOTP indépendant. En attendant l'assistant d'import (phase 6b), les comptes de test sont
 * importés par la messagerie.
 * Prérequis : dist/ à jour (« npm run test:e2e » reconstruit avant de lancer les tests).
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { Page } from 'puppeteer-core';
import type { ExtensionPage } from '../../src/messaging/sender-policy.ts';
import { expectOk } from '../unit/support/result.ts';
import { ACCOUNTS, ALICE, BOB } from './support/accounts.ts';
import { installedBrowsers, launchWithExtension, temporaryProfile, type ExtensionSession, type TemporaryProfile } from './support/browsers.ts';
import { CSP_PROBE, describeThrown, evaluateUnderPageCsp } from './support/csp.ts';
import { assertLockAlarm, extensionPageUrl, lockAlarm, messagesFrom, withExtensionPage } from './support/extension-pages.ts';
import { referenceCode, referenceCodesBetween } from './support/totp-oracle.ts';

const DIST = path.resolve(import.meta.dirname, '..', '..', 'dist');
const PASSPHRASE = 'cheval correct pile agrafe';
const NEW_PASSPHRASE = 'une toute nouvelle phrase de passe';
const MINUTE_MS = 60_000;
/** Argon2id (256 Mio) prend environ une seconde : large marge pour une création ou un déverrouillage. */
const DERIVATION_TIMEOUT_MS = 20_000;
/** La popup s'actualise à la première échéance des codes : au plus 30 s pour un compte à 30 s, plus une marge. */
const REFRESH_TIMEOUT_MS = 40_000;
/** Bouton du formulaire de changement de phrase de passe, dont le titre porte le même texte. */
const CHANGE_SUBMIT = 'form[aria-labelledby="phrase-titre"] button[type="submit"]';

interface ShownAccount {
  readonly id: string;
  readonly issuer: string;
  readonly name: string;
  /** Code sans espaces, tel qu'affiché (chiffres ou points de masquage). */
  readonly code: string;
  readonly selected: boolean;
}

/** Ouvre une page de l'extension et relève toute erreur : exception non rattrapée ou erreur de la console. */
async function openPage(session: ExtensionSession, name: ExtensionPage, errors: string[]): Promise<Page> {
  const page = await session.browser.newPage();
  page.on('pageerror', (error) => {
    errors.push(`${name} : ${describeThrown(error)}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(`${name} : ${message.text()}`);
    }
  });
  await page.goto(extensionPageUrl(session, name), { waitUntil: 'load' });
  return page;
}

async function withPage(session: ExtensionSession, name: ExtensionPage, errors: string[], use: (page: Page) => Promise<void>): Promise<void> {
  const page = await openPage(session, name, errors);
  try {
    await use(page);
  } finally {
    // La popup se ferme d'elle-même après avoir ouvert une autre page.
    if (!page.isClosed()) {
      await page.close();
    }
  }
}

/** Vrai si la page se ferme d'elle-même avant le délai. */
async function waitForClose(page: Page, timeoutMs: number): Promise<boolean> {
  if (page.isClosed()) {
    return true;
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(page.isClosed());
    }, timeoutMs);
    page.once('close', () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

async function waitForText(page: Page, selector: string, expected: string): Promise<void> {
  await page.waitForFunction((target, text) => document.querySelector(target)?.textContent === text, { timeout: 10_000 }, selector, expected);
}

async function isDisabled(page: Page, selector: string): Promise<boolean> {
  return page.$eval(selector, (element) => element instanceof HTMLButtonElement && element.disabled);
}

async function waitForAccountCount(page: Page, count: number): Promise<void> {
  await page.waitForFunction((expected) => document.querySelectorAll('.account').length === expected, { timeout: 10_000 }, count);
}

async function shownAccounts(page: Page): Promise<ShownAccount[]> {
  return page.$$eval('.account', (items) =>
    items.map((item) => ({
      id: item.getAttribute('data-account-id') ?? '',
      issuer: item.querySelector('.account__issuer')?.textContent ?? '',
      name: item.querySelector('.account__name')?.textContent ?? '',
      code: (item.querySelector('.account__code')?.textContent ?? '').replaceAll(' ', ''),
      selected: item.classList.contains('account--selected'),
    })),
  );
}

async function clipboardText(page: Page): Promise<string> {
  return page.evaluate(() => navigator.clipboard.readText());
}

/** Les codes affichés doivent être ceux du calcul de référence, pour l'instant de la lecture. */
async function assertShownCodes(page: Page, expected: readonly (typeof ALICE)[]): Promise<void> {
  const readFrom = Date.now() - 2_000;
  const shown = await shownAccounts(page);
  const readTo = Date.now();
  assert.deepEqual(
    shown.map(({ issuer, name }) => [issuer, name]),
    expected.map(({ issuer, account }) => [issuer, account]),
  );
  for (const [index, account] of expected.entries()) {
    const code = shown[index]?.code ?? '';
    assert.ok(referenceCodesBetween(account, readFrom, readTo).has(code), `${account.issuer} : code affiché ${code}`);
  }
}

const browsers = await installedBrowsers();

for (const target of browsers) {
  describe(`${target.label} : pages du coffre`, () => {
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
      const origin = `chrome-extension://${session.extensionId}`;
      await session.browser.setPermission(
        origin,
        { permission: { name: 'clipboard-read' }, state: 'granted' },
        { permission: { name: 'clipboard-write' }, state: 'granted' },
      );
    });

    after(async () => {
      try {
        await session?.close();
      } finally {
        await profile?.remove();
      }
    });

    it('ouvre la page d\'accueil à l\'installation', async () => {
      const onboarding = await current().browser.waitForTarget((candidate) => candidate.url() === extensionPageUrl(current(), 'onboarding'), {
        timeout: 15_000,
      });
      assert.equal(onboarding.url(), extensionPageUrl(current(), 'onboarding'));
    });

    it('guide la saisie de la phrase de passe, puis crée le coffre', async () => {
      await withPage(current(), 'onboarding', errors, async (page) => {
        await page.waitForSelector('#creation-phrase');
        assert.equal(await isDisabled(page, 'button[type="submit"]'), true);
        await page.type('#creation-phrase', 'cheval');
        await waitForText(page, '#creation-retour', 'Encore 8 caractères au minimum.');
        await page.type('#creation-phrase', PASSPHRASE.slice('cheval'.length));
        await page.type('#creation-confirmation', `${PASSPHRASE}s`);
        await waitForText(page, '#creation-retour', 'Les deux saisies ne correspondent pas.');
        assert.equal(await isDisabled(page, 'button[type="submit"]'), true);
        await page.focus('#creation-confirmation');
        await page.keyboard.press('Backspace');
        await waitForText(page, '#creation-retour', 'Phrase de passe valable.');
        await page.click('button[type="submit"]');
        await page.waitForSelector('#coffre-cree', { timeout: DERIVATION_TIMEOUT_MS });
        assert.deepEqual(await messagesFrom(page).client({ kind: 'vault/status' }), { ok: true, value: { state: 'deverrouille' } });
      });
    });

    it('affiche dans la popup le code juste de chaque compte', async () => {
      await withExtensionPage(current(), 'import', async ({ client }) => {
        assert.deepEqual(await client({ kind: 'accounts/import', accounts: ACCOUNTS }), { ok: true, value: { added: 2, duplicates: 0 } });
      });
      await withPage(current(), 'popup', errors, async (page) => {
        await waitForAccountCount(page, ACCOUNTS.length);
        await assertShownCodes(page, ACCOUNTS);
      });
    });

    it('cherche, se déplace au clavier et copie le code choisi', async () => {
      await withPage(current(), 'popup', errors, async (page) => {
        await page.bringToFront();
        await waitForAccountCount(page, 2);
        await page.type('#recherche', 'banq');
        await waitForAccountCount(page, 1);
        assert.deepEqual(
          (await shownAccounts(page)).map(({ issuer }) => issuer),
          [BOB.issuer],
        );
        await page.keyboard.press('Escape');
        await waitForAccountCount(page, 2);
        assert.deepEqual(
          (await shownAccounts(page)).map(({ selected }) => selected),
          [true, false],
        );
        await page.keyboard.press('ArrowDown');
        await page.waitForSelector('.account--selected:nth-child(2)');
        const copiedFrom = Date.now() - 2_000;
        await page.keyboard.press('Enter');
        await waitForText(page, '.notice--succes', 'Code de Banque (bob) copié.');
        assert.ok(referenceCodesBetween(BOB, copiedFrom, Date.now()).has(await clipboardText(page)));
      });
    });

    it('applique le délai de verrouillage choisi dans les options', async () => {
      await withPage(current(), 'options', errors, async (page) => {
        await page.waitForSelector('#delai');
        await page.locator('#delai').fill('10');
        const sentAt = Date.now();
        await page.click('#delai ~ button[type="submit"]');
        await waitForText(page, '.notice--succes', 'Réglage enregistré.');
        await assertLockAlarm(current(), sentAt, Date.now(), 10 * MINUTE_MS);
      });
    });

    it('masque les codes quand l\'option est active, sans empêcher la copie', async () => {
      await withPage(current(), 'options', errors, async (page) => {
        await page.waitForSelector('#masquage');
        await page.click('#masquage');
        await waitForText(page, '.notice--succes', 'Réglage enregistré.');
      });
      await withPage(current(), 'popup', errors, async (page) => {
        await page.bringToFront();
        await waitForAccountCount(page, 2);
        const [first] = await shownAccounts(page);
        assert.equal(first?.code, '••••••');
        const copiedFrom = Date.now() - 2_000;
        await page.click('.account:first-child .account__copy');
        await waitForText(page, '.notice--succes', 'Code de Exemple (alice@example.com) copié.');
        assert.ok(referenceCodesBetween(ALICE, copiedFrom, Date.now()).has(await clipboardText(page)));
        await page.click('.account:first-child .account__footer button[aria-label^="Afficher"]');
        await page.waitForSelector('.account:first-child .account__code[data-masked="non"]');
        const [revealed] = await shownAccounts(page);
        assert.ok(referenceCodesBetween(ALICE, copiedFrom, Date.now()).has(revealed?.code ?? ''));
      });
      await withPage(current(), 'options', errors, async (page) => {
        await page.waitForSelector('#masquage');
        await page.click('#masquage');
        await waitForText(page, '.notice--succes', 'Réglage enregistré.');
      });
    });

    it('supprime un compte après confirmation', async () => {
      await withPage(current(), 'popup', errors, async (page) => {
        await waitForAccountCount(page, 2);
        await page.click('.account:nth-child(2) .account__footer .button--danger');
        await page.locator('::-p-text("Oui, supprimer")').click();
        await waitForAccountCount(page, 1);
        await waitForText(page, '.notice--succes', 'Banque (bob) supprimé.');
        await assertShownCodes(page, [ALICE]);
      });
    });

    it('verrouille, refuse une mauvaise phrase de passe, puis déverrouille', async () => {
      await withPage(current(), 'popup', errors, async (page) => {
        await waitForAccountCount(page, 1);
        await page.locator('::-p-text(Verrouiller)').click();
        await page.waitForSelector('#phrase');
        assert.equal(await lockAlarm(current()), undefined, 'Coffre verrouillé : plus d\'alarme.');
        await page.type('#phrase', 'mauvaise phrase de passe');
        await page.keyboard.press('Enter');
        await waitForText(page, '.notice--erreur', 'Phrase de passe incorrecte.');
        await page.type('#phrase', PASSPHRASE);
        await page.keyboard.press('Enter');
        await page.waitForSelector('.account', { timeout: DERIVATION_TIMEOUT_MS });
        await assertShownCodes(page, [ALICE]);
      });
    });

    it('change la phrase de passe depuis les options', async () => {
      await withPage(current(), 'options', errors, async (page) => {
        await page.waitForSelector('#phrase-actuelle');
        await page.type('#phrase-actuelle', 'mauvaise phrase de passe');
        await page.type('#nouvelle-phrase', NEW_PASSPHRASE);
        await page.type('#nouvelle-confirmation', NEW_PASSPHRASE);
        await page.click(CHANGE_SUBMIT);
        await page.waitForSelector('.section .notice--erreur', { timeout: DERIVATION_TIMEOUT_MS });
        await waitForText(page, '.section .notice--erreur', 'Phrase de passe incorrecte.');
        await page.type('#phrase-actuelle', PASSPHRASE);
        await page.click(CHANGE_SUBMIT);
        await page.waitForSelector('.section .notice--succes', { timeout: DERIVATION_TIMEOUT_MS });
        await page.locator('::-p-text("Verrouiller maintenant")').click();
        await page.waitForSelector('::-p-text("Coffre verrouillé.")');
      });
      await withPage(current(), 'popup', errors, async (page) => {
        await page.waitForSelector('#phrase');
        await page.type('#phrase', PASSPHRASE);
        await page.keyboard.press('Enter');
        await waitForText(page, '.notice--erreur', 'Phrase de passe incorrecte.');
        await page.type('#phrase', NEW_PASSPHRASE);
        await page.keyboard.press('Enter');
        await page.waitForSelector('.account', { timeout: DERIVATION_TIMEOUT_MS });
      });
    });

    it('revient au déverrouillage quand le coffre se verrouille, popup ouverte', async () => {
      await withPage(current(), 'popup', errors, async (popup) => {
        await waitForAccountCount(popup, 1);
        await withExtensionPage(current(), 'options', async ({ client }) => {
          expectOk(await client({ kind: 'vault/lock' }));
        });
        await popup.waitForSelector('#phrase', { timeout: REFRESH_TIMEOUT_MS });
      });
    });

    it('ouvre l\'assistant d\'import depuis la popup', async () => {
      await withPage(current(), 'popup', errors, async (page) => {
        await page.waitForSelector('#phrase');
        await page.type('#phrase', NEW_PASSPHRASE);
        await page.keyboard.press('Enter');
        await page.waitForSelector('.account', { timeout: DERIVATION_TIMEOUT_MS });
        await page.locator('::-p-text(Importer)').click();
        const importTab = await current().browser.waitForTarget((candidate) => candidate.url() === extensionPageUrl(current(), 'import'));
        await (await importTab.page())?.close();
        assert.equal(await waitForClose(page, 5_000), true, 'La popup se ferme après avoir ouvert l\'assistant d\'import.');
      });
    });

    it('efface le coffre seulement après confirmation', async () => {
      await withPage(current(), 'options', errors, async (page) => {
        await page.waitForSelector('#effacement');
        const submit = '.section--danger button[type="submit"]';
        await page.type('#effacement', 'EFFACE');
        assert.equal(await isDisabled(page, submit), true);
        await page.type('#effacement', 'R');
        assert.equal(await isDisabled(page, submit), false);
        await page.click(submit);
        await page.waitForSelector('::-p-text("Coffre effacé.")');
        assert.deepEqual(await messagesFrom(page).client({ kind: 'vault/status' }), { ok: true, value: { state: 'absent' } });
      });
      await withPage(current(), 'popup', errors, async (page) => {
        await page.waitForSelector('::-p-text("Créer le coffre")');
      });
    });

    it('n\'a relevé aucune erreur, et applique la CSP et Trusted Types sur chaque page', async () => {
      assert.deepEqual(errors, []);
      // Les actions refusées par la sonde s'inscrivent dans la console : ces pages-là ne sont pas surveillées.
      for (const name of ['onboarding', 'popup', 'options'] as const) {
        await withExtensionPage(current(), name, async ({ page }) => {
          assert.deepEqual(await evaluateUnderPageCsp(page, CSP_PROBE), { eval: 'bloqué', newFunction: 'bloqué', innerHTML: 'bloqué' }, name);
        });
      }
      // Le calcul de référence est bien indépendant : il redonne le vecteur de la RFC 6238 (annexe B, 59 s).
      assert.equal(referenceCode({ ...ALICE, digits: 8 }, 59_000), '94287082');
    });
  });
}
