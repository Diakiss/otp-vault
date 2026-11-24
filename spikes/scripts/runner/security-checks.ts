/**
 * Surface d'attaque : une extension « attaquante » et une page web hostile tentent
 * de joindre l'extension du banc. Témoins positif et négatif pour valider la méthode.
 */
import type { Browser } from 'puppeteer-core';
import type { ContactAttempt } from '../../src/shared/report-types.ts';
import { openExtensionPage, serviceWorkerOf, type ExtensionIds } from './browser-session.ts';

const HOSTILE_ORIGIN = 'https://page-hostile.invalid';
const HOSTILE_HTML = '<!doctype html><title>page hostile</title><p>page hostile simulée</p>';

/** Exposé par src/probe/sw.ts dans le worker de la sonde. */
interface ProbeGlobal {
  readonly spikeProbe: { contact(targetId: string): Promise<readonly ContactAttempt[]> };
}

export interface LabelledAttempt extends ContactAttempt {
  readonly target: string;
  readonly expectedReached: boolean;
}

export interface HostilePageReport {
  readonly chromeRuntimeExposed: boolean;
  readonly fetchExtensionResource: string;
  readonly imageExtensionResource: string;
}

export interface MessagingReport {
  readonly attempts: readonly LabelledAttempt[];
  /** Appels reçus par l'écouteur externe du banc : doit rester à 0. */
  readonly spikeExternalListenerCalls: number;
  readonly hostilePage: HostilePageReport;
}

async function readExternalCounter(browser: Browser, spikeId: string): Promise<number> {
  const page = await openExtensionPage(browser, spikeId, 'diagnostics.html');
  try {
    return await page.evaluate(async () => {
      const stored: Record<string, unknown> = await chrome.storage.local.get('externalReceived');
      const value = stored['externalReceived'];
      return typeof value === 'number' ? value : 0;
    });
  } finally {
    await page.close();
  }
}

async function runHostilePageCheck(browser: Browser, spikeId: string): Promise<HostilePageReport> {
  const page = await browser.newPage();
  try {
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      if (request.url().startsWith(HOSTILE_ORIGIN)) {
        void request.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: HOSTILE_HTML });
      } else {
        void request.continue();
      }
    });
    await page.goto(`${HOSTILE_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
    return await page.evaluate(async (extensionId) => {
      const chromeObject: unknown = Reflect.get(globalThis, 'chrome');
      const runtime: unknown = typeof chromeObject === 'object' && chromeObject !== null
        ? Reflect.get(chromeObject, 'runtime')
        : undefined;
      const chromeRuntimeExposed = typeof runtime === 'object' && runtime !== null
        && typeof Reflect.get(runtime, 'sendMessage') === 'function';
      let fetchExtensionResource: string;
      try {
        const response = await fetch(`chrome-extension://${extensionId}/manifest.json`);
        fetchExtensionResource = `lu (HTTP ${response.status})`;
      } catch (error) {
        fetchExtensionResource = `refusé (${String(error)})`;
      }
      const imageExtensionResource = await new Promise<string>((resolve) => {
        const image = new Image();
        image.addEventListener('load', () => resolve('chargée'));
        image.addEventListener('error', () => resolve('refusée'));
        image.src = `chrome-extension://${extensionId}/fixtures/otpauth-unique--net.png`;
      });
      return { chromeRuntimeExposed, fetchExtensionResource, imageExtensionResource };
    }, spikeId);
  } finally {
    await page.close();
  }
}

export async function runMessagingChecks(browser: Browser, ids: ExtensionIds): Promise<MessagingReport> {
  const probe = await serviceWorkerOf(browser, ids.probe);
  const targets = [
    { target: 'banc : externally_connectable { ids: [] } + écouteur externe', id: ids.spike, expectedReached: false },
    { target: 'témoin ouvert : sans clé, avec écouteur externe', id: ids.controlOpen, expectedReached: true },
    { target: 'témoin silencieux : sans clé, sans écouteur externe', id: ids.controlSilent, expectedReached: false },
  ] as const;
  const attempts: LabelledAttempt[] = [];
  for (const { target, id, expectedReached } of targets) {
    // Fonction sérialisée puis exécutée dans le worker de la sonde, où `spikeProbe` existe.
    const results = await probe.evaluate(
      (targetId) => (globalThis as unknown as ProbeGlobal).spikeProbe.contact(targetId),
      id,
    );
    attempts.push(...results.map((attempt) => ({ ...attempt, target, expectedReached })));
  }
  return {
    attempts,
    spikeExternalListenerCalls: await readExternalCounter(browser, ids.spike),
    hostilePage: await runHostilePageCheck(browser, ids.spike),
  };
}
