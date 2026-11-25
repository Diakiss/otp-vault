/**
 * Pages de l'extension pilotées comme par l'utilisateur (ADR-0011, ADR-0012) : ouverture surveillée, attente d'un
 * texte, lecture de la liste des comptes de la popup et comparaison au calcul TOTP de référence.
 */
import assert from 'node:assert/strict';
import type { Page } from 'puppeteer-core';
import type { ImportedAccountDto } from '../../../src/messaging/protocol.ts';
import type { ExtensionPage } from '../../../src/messaging/sender-policy.ts';
import type { ExtensionSession } from './browsers.ts';
import { describeThrown } from './csp.ts';
import { extensionPageUrl } from './extension-pages.ts';
import { referenceCodesBetween } from './totp-oracle.ts';

export interface ShownAccount {
  readonly id: string;
  readonly issuer: string;
  readonly name: string;
  /** Code sans espaces, tel qu'affiché (chiffres ou points de masquage). */
  readonly code: string;
  readonly selected: boolean;
}

/** Ouvre une page de l'extension et relève toute erreur : exception non rattrapée ou erreur de la console. */
export async function openPage(session: ExtensionSession, name: ExtensionPage, errors: string[]): Promise<Page> {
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

export async function withPage(session: ExtensionSession, name: ExtensionPage, errors: string[], use: (page: Page) => Promise<void>): Promise<void> {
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
export async function waitForClose(page: Page, timeoutMs: number): Promise<boolean> {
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

export async function waitForText(page: Page, selector: string, expected: string): Promise<void> {
  await page.waitForFunction((target, text) => document.querySelector(target)?.textContent === text, { timeout: 10_000 }, selector, expected);
}

export async function isDisabled(page: Page, selector: string): Promise<boolean> {
  return page.$eval(selector, (element) => element instanceof HTMLButtonElement && element.disabled);
}

export async function waitForAccountCount(page: Page, count: number): Promise<void> {
  await page.waitForFunction((expected) => document.querySelectorAll('.account').length === expected, { timeout: 10_000 }, count);
}

export async function shownAccounts(page: Page): Promise<ShownAccount[]> {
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

export async function clipboardText(page: Page): Promise<string> {
  return page.evaluate(() => navigator.clipboard.readText());
}

/** Les codes affichés doivent être ceux du calcul de référence, pour l'instant de la lecture. */
export async function assertShownCodes(page: Page, expected: readonly ImportedAccountDto[]): Promise<void> {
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
