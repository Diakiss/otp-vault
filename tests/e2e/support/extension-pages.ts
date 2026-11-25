/**
 * Pages de l'extension pilotées par les tests de bout en bout (ADR-0010, ADR-0011) : messages envoyés depuis une
 * page, comme ceux de l'interface, et alarme du verrouillage automatique lue dans le service worker.
 */
import assert from 'node:assert/strict';
import type { Page } from 'puppeteer-core';
import { LOCK_ALARM } from '../../../src/infrastructure/chrome-lock-scheduler.ts';
import { createVaultClient, type SendMessage, type VaultClient } from '../../../src/messaging/client.ts';
import type { ExtensionPage } from '../../../src/messaging/sender-policy.ts';
import { extensionServiceWorker, type ExtensionSession } from './browsers.ts';

/** Délai de verrouillage par défaut (ADR-0009). */
export const LOCK_DELAY_MS = 5 * 60_000;
/** Marge autour de l'échéance attendue de l'alarme, pour l'arrondi éventuel du navigateur. */
export const ALARM_TOLERANCE_MS = 1_000;

export interface ExtensionPageHandle {
  readonly page: Page;
  /** Envoi brut, pour les messages que le client typé ne permet pas d'écrire. */
  readonly send: SendMessage;
  readonly client: VaultClient;
}

export function extensionPageUrl(session: ExtensionSession, name: ExtensionPage): string {
  return `chrome-extension://${session.extensionId}/${name}.html`;
}

/** Messages envoyés depuis une page déjà ouverte de l'extension. */
export function messagesFrom(page: Page): Omit<ExtensionPageHandle, 'page'> {
  const send: SendMessage = (message) => page.evaluate((payload) => chrome.runtime.sendMessage<unknown, unknown>(payload), message);
  return { send, client: createVaultClient(send) };
}

/** Ouvre une page de l'extension ; ses messages partent de cette page, comme ceux de l'interface. */
export async function withExtensionPage(
  session: ExtensionSession,
  name: ExtensionPage,
  use: (handle: ExtensionPageHandle) => Promise<void>,
): Promise<void> {
  const page = await session.browser.newPage();
  try {
    await page.goto(extensionPageUrl(session, name), { waitUntil: 'load' });
    await use({ page, ...messagesFrom(page) });
  } finally {
    await page.close();
  }
}

export async function lockAlarm(session: ExtensionSession): Promise<chrome.alarms.Alarm | undefined> {
  const worker = await extensionServiceWorker(session.browser, session.extensionId);
  return worker.evaluate((name) => chrome.alarms.get(name), LOCK_ALARM);
}

/** L'alarme du verrouillage automatique doit tomber `delayMs` après l'action envoyée entre `sentAt` et `repliedAt`. */
export async function assertLockAlarm(session: ExtensionSession, sentAt: number, repliedAt: number, delayMs = LOCK_DELAY_MS): Promise<void> {
  const alarm = await lockAlarm(session);
  assert.ok(alarm, 'Alarme du verrouillage automatique absente');
  assert.ok(
    alarm.scheduledTime >= sentAt + delayMs - ALARM_TOLERANCE_MS && alarm.scheduledTime <= repliedAt + delayMs + ALARM_TOLERANCE_MS,
    `Échéance inattendue : ${alarm.scheduledTime - sentAt} ms après l'action`,
  );
}
