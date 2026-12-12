/**
 * Déverrouillage par empreinte de bout en bout (phase 9, ADR-0015). Dans chaque navigateur installé, un
 * authentificateur virtuel du protocole DevTools tient lieu de Touch ID : clé d'accès de la plateforme, vérification
 * de l'utilisateur, avec ou sans PRF. Il appartient à un onglet : l'activation (options) puis le déverrouillage
 * (popup) se font dans le même onglet, que le routeur reconnaît d'après le chemin de la page. Le coffre de départ est
 * rempli par la messagerie : seuls les parcours de l'empreinte passent par l'interface.
 * Prérequis : dist/ à jour (« npm run test:e2e » reconstruit avant de lancer les tests).
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, describe, it } from 'node:test';
import type { CDPSession, Page } from 'puppeteer-core';
import { expectOk } from '../unit/support/result.ts';
import { ACCOUNTS } from './support/accounts.ts';
import { installedBrowsers, launchWithExtension, type ExtensionSession } from './support/browsers.ts';
import { describeThrown } from './support/csp.ts';
import { extensionPageUrl, messagesFrom, withExtensionPage } from './support/extension-pages.ts';
import { assertShownCodes, waitForAccountCount } from './support/ui-pages.ts';

const DIST = path.resolve(import.meta.dirname, '..', '..', 'dist');
const PASSPHRASE = 'cheval correct pile agrafe';
const NEW_PASSPHRASE = 'une toute nouvelle phrase de passe';
/** Activer l'empreinte vérifie la phrase de passe par Argon2id : large marge pour un navigateur chargé. */
const DERIVATION_TIMEOUT_MS = 40_000;
/** Temps laissé à la popup pour lire l'état de l'empreinte, avant de constater l'absence du bouton. */
const STATUS_READ_MS = 1_000;
const UNLOCK_BUTTON = '::-p-text("Déverrouiller avec l\'empreinte")';

interface AuthenticatorTab {
  readonly page: Page;
  readonly cdp: CDPSession;
  readonly authenticatorId: string;
}

/** Onglet muni d'un authentificateur virtuel, avant le chargement de toute page : la page le voit dès son ouverture. */
async function tabWithAuthenticator(session: ExtensionSession, hasPrf: boolean, errors: string[]): Promise<AuthenticatorTab> {
  const page = await session.browser.newPage();
  page.on('pageerror', (error) => {
    errors.push(`${page.url()} : ${describeThrown(error)}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(`${page.url()} : ${message.text()}`);
    }
  });
  const cdp = await page.createCDPSession();
  await cdp.send('WebAuthn.enable', { enableUI: false });
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      ctap2Version: 'ctap2_1',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
      hasPrf,
    },
  });
  return { page, cdp, authenticatorId };
}

async function goTo(page: Page, session: ExtensionSession, name: 'options' | 'popup'): Promise<void> {
  await page.goto(extensionPageUrl(session, name), { waitUntil: 'load' });
  await page.bringToFront();
}

async function waitForNotice(page: Page, tone: 'succes' | 'erreur', text: string): Promise<void> {
  await page.waitForFunction(
    (selector, expected) => Array.from(document.querySelectorAll(selector)).some((notice) => notice.textContent === expected),
    { timeout: DERIVATION_TIMEOUT_MS },
    `.notice--${tone}`,
    text,
  );
}

/** Tape la phrase de passe dans la section de l'empreinte et envoie le formulaire. */
async function submitFingerprintForm(page: Page, passphrase: string): Promise<void> {
  await page.waitForSelector('#empreinte-phrase');
  await page.type('#empreinte-phrase', passphrase);
  await page.click('form[aria-labelledby="empreinte-titre"] button[type="submit"]');
}

const browsers = await installedBrowsers();

for (const target of browsers) {
  describe(`${target.label} : déverrouillage par empreinte`, () => {
    let session: ExtensionSession | undefined;
    const errors: string[] = [];
    const tabs: AuthenticatorTab[] = [];

    const openTab = async (hasPrf: boolean): Promise<AuthenticatorTab & { readonly session: ExtensionSession }> => {
      if (session === undefined) {
        assert.fail('Navigateur non lancé');
      }
      const tab = await tabWithAuthenticator(session, hasPrf, errors);
      tabs.push(tab);
      return { ...tab, session };
    };

    before(async () => {
      const launched = await launchWithExtension(target, DIST);
      session = launched;
      // L'accueil s'ouvre à l'installation : l'attendre évite qu'il prenne le premier plan pendant un test.
      await launched.browser.waitForTarget((candidate) => candidate.url() === extensionPageUrl(launched, 'onboarding'), { timeout: 15_000 });
      await withExtensionPage(launched, 'onboarding', async ({ client }) => {
        expectOk(await client({ kind: 'vault/create', passphrase: PASSPHRASE }));
      });
      await withExtensionPage(launched, 'import', async ({ client }) => {
        expectOk(await client({ kind: 'accounts/import', accounts: ACCOUNTS }));
      });
    });

    after(async () => {
      for (const { cdp } of tabs) {
        await cdp.detach().catch(() => undefined);
      }
      await session?.close();
    });

    it('active l\'empreinte depuis les options, puis déverrouille la popup avec elle : codes justes', async () => {
      const { page, cdp, authenticatorId, session: current } = await openTab(true);
      await goTo(page, current, 'options');
      await page.waitForSelector('::-p-text("Empreinte désactivée.")');
      await submitFingerprintForm(page, PASSPHRASE);
      await waitForNotice(page, 'succes', 'Empreinte activée : la popup propose maintenant de déverrouiller avec elle.');
      assert.equal(await page.$eval('#empreinte-phrase', (input) => input instanceof HTMLInputElement && input.value), '', 'phrase de passe effacée');
      assert.equal(expectOk(await messagesFrom(page).client({ kind: 'fingerprint/status' })).state, 'active');
      const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
      assert.equal(credentials.length, 1, 'une seule clé d\'accès');
      assert.equal(credentials[0]?.isResidentCredential, true);

      expectOk(await messagesFrom(page).client({ kind: 'vault/lock' }));
      await goTo(page, current, 'popup');
      await page.locator(UNLOCK_BUTTON).click();
      await waitForAccountCount(page, ACCOUNTS.length);
      await assertShownCodes(page, ACCOUNTS);
      assert.deepEqual(await messagesFrom(page).client({ kind: 'vault/status' }), { ok: true, value: { state: 'deverrouille' } });
    });

    it('désactive d\'office l\'empreinte au changement de phrase de passe : la popup ne la propose plus', async () => {
      const { page, session: current } = await openTab(true);
      await goTo(page, current, 'options');
      expectOk(await messagesFrom(page).client({ kind: 'vault/change-passphrase', current: PASSPHRASE, next: NEW_PASSPHRASE }));
      assert.equal(expectOk(await messagesFrom(page).client({ kind: 'fingerprint/status' })).state, 'inactive');
      expectOk(await messagesFrom(page).client({ kind: 'vault/lock' }));
      await goTo(page, current, 'popup');
      await page.waitForSelector('#phrase');
      await delay(STATUS_READ_MS);
      assert.equal(await page.$(UNLOCK_BUTTON), null, 'bouton de l\'empreinte absent');
      assert.deepEqual(await messagesFrom(page).client({ kind: 'vault/unlock', passphrase: NEW_PASSPHRASE }), { ok: true, value: null });
    });

    it('refuse l\'activation avec un authentificateur sans PRF, sans rien enregistrer', async () => {
      const { page, session: current } = await openTab(false);
      await goTo(page, current, 'options');
      await page.waitForSelector('::-p-text("Empreinte désactivée.")');
      await submitFingerprintForm(page, NEW_PASSPHRASE);
      await waitForNotice(page, 'erreur', 'Ce navigateur ou cet appareil ne permet pas de déverrouiller le coffre par empreinte.');
      assert.equal(expectOk(await messagesFrom(page).client({ kind: 'fingerprint/status' })).state, 'inactive');
    });

    it('n\'a relevé aucune erreur dans les pages', () => {
      assert.deepEqual(errors, []);
    });
  });
}
