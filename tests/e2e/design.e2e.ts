/**
 * Refonte visuelle de bout en bout (phase 11, ADR-0017). Dans chaque navigateur installé, un coffre de trois comptes,
 * dont un aux libellés très longs : chaque bouton a un nom, chaque icône son infobulle, la popup tient dans sa largeur,
 * la corbeille n'apparaît qu'au survol, le message « Code copié » flotte sans décaler la liste ni capter les clics, le
 * thème suit le réglage clair ou sombre du système, un bouton-icône s'actionne quand on vise son nom, et rien ne bouge
 * après le premier affichage. Aucune erreur dans les pages, violations de la CSP comprises.
 * Prérequis : dist/ à jour (« npm run test:e2e » reconstruit avant de lancer les tests).
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, describe, it } from 'node:test';
import type { Page } from 'puppeteer-core';
import { expectOk } from '../unit/support/result.ts';
import { ACCOUNTS, ALICE } from './support/accounts.ts';
import { installedBrowsers, launchWithExtension, type ExtensionSession } from './support/browsers.ts';
import { extensionPageUrl, withExtensionPage } from './support/extension-pages.ts';
import { waitForAccountCount, withPage } from './support/ui-pages.ts';

const DIST = path.resolve(import.meta.dirname, '..', '..', 'dist');
const PASSPHRASE = 'cheval correct pile agrafe';
/** Libellés plus longs que la ligne : ils doivent être coupés, jamais élargir la popup. Secret de la RFC 6238 (SHA-512). */
const LONG = {
  ...ALICE,
  issuer: 'Un service au nom vraiment très long pour la popup',
  account: 'une.adresse.particulierement.longue@exemple.fr',
  secret: Buffer.from('1234567890123456789012345678901234567890123456789012345678901234').toString('base64'),
};
const ACCOUNT_COUNT = ACCOUNTS.length + 1;
/** Durée des transitions de la feuille de style (120 ms), avec de la marge. */
const TRANSITION_MS = 400;
/** Délai laissé aux lectures tardives : un décalage de la mise en page aurait lieu avant sa fin. */
const SETTLE_MS = 1_500;
/** Délai d'un clic par le nom : bien plus court que celui des tests, pour un échec rapide. */
const CLICK_TIMEOUT_MS = 5_000;
/** Fenêtre assez haute pour toute la page des options : un décalage n'est relevé que dans la partie visible. */
const TALL_VIEWPORT = { width: 900, height: 2_400 };
const LIGHT_BACKGROUND = 'rgb(245, 246, 248)';
const DARK_BACKGROUND = 'rgb(17, 18, 20)';
const browsers = await installedBrowsers();

interface ButtonReport {
  readonly name: string;
  readonly iconOnly: boolean;
  readonly title: string;
  readonly hasIcon: boolean;
}

/** Nom de chaque bouton de la page, tel qu'un lecteur d'écran l'annonce, et ce que montre une icône seule. */
function buttonsOf(page: Page): Promise<ButtonReport[]> {
  return page.$$eval('button', (buttons) =>
    buttons.map((button) => ({
      name: (button.getAttribute('aria-label') ?? button.textContent).trim(),
      iconOnly: button.classList.contains('icon-button'),
      title: button.getAttribute('title') ?? '',
      hasIcon: button.querySelector('svg.icon') !== null,
    })),
  );
}

function assertNamedButtons(buttons: readonly ButtonReport[]): void {
  assert.ok(buttons.length > 0);
  for (const button of buttons) {
    assert.notEqual(button.name, '', 'bouton sans nom');
    if (button.iconOnly) {
      assert.ok(button.hasIcon, `${button.name} : icône absente`);
      assert.notEqual(button.title, '', `${button.name} : infobulle absente`);
    }
  }
}

/** Vrai si rien ne déborde en largeur : le corps de la page n'a pas à défiler de côté. */
function fitsWidth(page: Page): Promise<boolean> {
  return page.evaluate(() => document.body.scrollWidth <= document.body.clientWidth);
}

/**
 * Décalages de la mise en page depuis l'ouverture du document, relevés par le navigateur (API Layout Instability) :
 * un élément déjà affiché qui bouge, parce qu'un autre a grandi au-dessus de lui, en produit un.
 */
function layoutShifts(page: Page): Promise<number[]> {
  return page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const shifts: number[] = [];
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if ('value' in entry && typeof entry.value === 'number') {
              shifts.push(entry.value);
            }
          }
        }).observe({ type: 'layout-shift', buffered: true });
        setTimeout(() => {
          resolve(shifts);
        }, 200);
      }),
  );
}

function opacityOf(page: Page, selector: string): Promise<string> {
  return page.$eval(selector, (element) => getComputedStyle(element).opacity);
}

for (const target of browsers) {
  describe(`${target.label} : refonte visuelle`, () => {
    const errors: string[] = [];
    let session: ExtensionSession | undefined;
    const current = (): ExtensionSession => {
      assert.ok(session !== undefined, 'navigateur non lancé');
      return session;
    };

    before(async () => {
      session = await launchWithExtension(target, DIST);
      // L'accueil s'ouvre à l'installation : l'attendre évite qu'il prenne le premier plan pendant un test.
      await session.browser.waitForTarget((candidate) => candidate.url() === extensionPageUrl(current(), 'onboarding'), { timeout: 15_000 });
      await withExtensionPage(session, 'onboarding', async ({ client }) => {
        expectOk(await client({ kind: 'vault/create', passphrase: PASSPHRASE }));
      });
      await withExtensionPage(session, 'import', async ({ client }) => {
        expectOk(await client({ kind: 'accounts/import', accounts: [...ACCOUNTS, LONG] }));
      });
    });

    after(async () => {
      await session?.close();
    });

    it('nomme chaque bouton de la popup ; les actions de l\'en-tête sont des icônes avec leur infobulle', async () => {
      await withPage(current(), 'popup', errors, async (page) => {
        await waitForAccountCount(page, ACCOUNT_COUNT);
        assertNamedButtons(await buttonsOf(page));
        const header = await page.$$eval('.popup__actions .icon-button', (buttons) =>
          buttons.map((button) => [button.querySelector('.sr-only')?.textContent ?? '', button.getAttribute('title') ?? '']),
        );
        assert.deepEqual(header, [
          ['Importer', 'Importer'],
          ['Options', 'Options'],
          ['Verrouiller', 'Verrouiller'],
        ]);
        assert.equal(await page.$('.popup__footer'), null, 'l\'import est passé dans l\'en-tête');
      });
    });

    it('tient dans la largeur de la popup, en coupant les libellés trop longs', async () => {
      await withPage(current(), 'popup', errors, async (page) => {
        await waitForAccountCount(page, ACCOUNT_COUNT);
        assert.equal(await page.evaluate(() => document.body.clientWidth), 360);
        assert.equal(await fitsWidth(page), true);
        const cut = await page.$$eval('.account__issuer', (labels) => labels.some((label) => label.scrollWidth > label.clientWidth));
        assert.equal(cut, true, 'le libellé long est coupé par des points de suspension');
      });
    });

    it('ne montre la corbeille d\'un compte qu\'au survol, au focus ou sur la ligne choisie', async () => {
      await withPage(current(), 'popup', errors, async (page) => {
        await waitForAccountCount(page, ACCOUNT_COUNT);
        const trash = '.account:nth-child(2) .account__footer .button--danger';
        await page.mouse.move(0, 0);
        await delay(TRANSITION_MS);
        assert.equal(await opacityOf(page, '.account:nth-child(1) .account__footer .button--danger'), '1', 'ligne choisie');
        assert.equal(await opacityOf(page, trash), '0');
        await page.hover('.account:nth-child(2)');
        await delay(TRANSITION_MS);
        assert.equal(await opacityOf(page, trash), '1');
      });
    });

    it('fait flotter le message de copie en bas, sans décaler la liste ni capter les clics', async () => {
      await withPage(current(), 'popup', errors, async (page) => {
        await waitForAccountCount(page, ACCOUNT_COUNT);
        const listTop = (): Promise<number> => page.$eval('.accounts', (list) => list.getBoundingClientRect().top);
        const before = await listTop();
        await page.click('.account:first-child .account__copy');
        await page.waitForSelector('.popup__toast .notice');
        assert.equal(await listTop(), before);
        const style = await page.$eval('.popup__toast', (toast) => {
          const computed = getComputedStyle(toast);
          return [computed.position, computed.pointerEvents];
        });
        assert.deepEqual(style, ['fixed', 'none']);
      });
    });

    it('suit le thème clair ou sombre du système', async () => {
      await withPage(current(), 'popup', errors, async (page) => {
        const background = (): Promise<string> => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
        await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
        assert.equal(await background(), LIGHT_BACKGROUND);
        await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
        assert.equal(await background(), DARK_BACKGROUND);
      });
    });

    it('actionne un bouton-icône quand on vise son nom, comme le font un lecteur d\'écran et les autres tests', async () => {
      await withPage(current(), 'popup', errors, async (page) => {
        await waitForAccountCount(page, ACCOUNT_COUNT);
        const opened = current().browser.waitForTarget((candidate) => candidate.url() === extensionPageUrl(current(), 'options'), {
          timeout: CLICK_TIMEOUT_MS,
        });
        await page.locator('::-p-text(Options)').setTimeout(CLICK_TIMEOUT_MS).click();
        await (await (await opened).page())?.close();
      });
    });

    it('ne décale rien après le premier affichage, dans la popup et dans les options', async () => {
      await withPage(current(), 'popup', errors, async (page) => {
        await waitForAccountCount(page, ACCOUNT_COUNT);
        await delay(SETTLE_MS);
        assert.deepEqual(await layoutShifts(page), []);
      });
      await withPage(current(), 'options', errors, async (page) => {
        // La page est rechargée à la bonne taille : un changement de fenêtre déplace tout, sans être un défaut.
        await page.setViewport(TALL_VIEWPORT);
        await page.reload({ waitUntil: 'load' });
        await page.waitForSelector('form[aria-labelledby="effacement-titre"]');
        await delay(SETTLE_MS);
        assert.deepEqual(await layoutShifts(page), []);
      });
    });

    it('nomme chaque bouton des options, garde de vraies cases à cocher et tient dans une fenêtre étroite', async () => {
      await withPage(current(), 'options', errors, async (page) => {
        await page.setViewport({ width: 420, height: 800 });
        await page.waitForSelector('section[aria-labelledby="export-titre"]');
        assertNamedButtons(await buttonsOf(page));
        const switches = await page.$$eval('.checkbox input', (inputs) => inputs.map((input) => input instanceof HTMLInputElement && input.type));
        assert.ok(switches.length > 0);
        assert.ok(switches.every((type) => type === 'checkbox'));
        assert.equal(await fitsWidth(page), true);
      });
    });

    it('n\'a relevé aucune erreur dans les pages', () => {
      assert.deepEqual(errors, []);
    });
  });
}
