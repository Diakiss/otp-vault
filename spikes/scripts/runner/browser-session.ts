/**
 * Pilotage d'un vrai navigateur installé (Chrome, Brave) avec un profil temporaire isolé.
 * Chrome ≥ 137 ignore --load-extension : les extensions sont installées via CDP
 * (Extensions.loadUnpacked), ce qui exige `pipe: true` et --enable-unsafe-extension-debugging.
 */
import path from 'node:path';
import puppeteer, { type Browser, type Page, type WebWorker } from 'puppeteer-core';
import { isEnvelope, type RequestOf, type SpikeKind, type SpikeResponses } from '../../src/extension/protocol.ts';

export interface BrowserTarget {
  readonly id: 'chrome' | 'brave';
  readonly label: string;
  readonly executablePath: string;
}

export const BROWSER_TARGETS: readonly BrowserTarget[] = [
  { id: 'chrome', label: 'Google Chrome', executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' },
  { id: 'brave', label: 'Brave', executablePath: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser' },
];

export interface ExtensionIds {
  readonly spike: string;
  readonly controlOpen: string;
  readonly controlSilent: string;
  readonly probe: string;
}

const EXTENSION_DIRS: Readonly<Record<keyof ExtensionIds, string>> = {
  spike: 'spike',
  controlOpen: 'control-open',
  controlSilent: 'control-silent',
  probe: 'probe',
};

const WORKER_TIMEOUT_MS = 15_000;

export function launchBrowser(target: BrowserTarget, profileDir: string, fakeVideoPath: string): Promise<Browser> {
  return puppeteer.launch({
    executablePath: target.executablePath,
    headless: true,
    pipe: true,
    enableExtensions: true,
    userDataDir: profileDir,
    args: [
      '--enable-unsafe-extension-debugging',
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${fakeVideoPath}`,
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });
}

/** Installe les 4 extensions, ou réutilise celles déjà présentes dans le profil (même chemin = même ID). */
export async function installExtensions(browser: Browser, distDir: string): Promise<ExtensionIds> {
  const installed = await browser.extensions();
  const byPath = new Map([...installed.values()].map((extension) => [path.resolve(extension.path), extension.id]));
  const install = async (key: keyof ExtensionIds): Promise<string> => {
    const directory = path.join(distDir, EXTENSION_DIRS[key]);
    return byPath.get(path.resolve(directory)) ?? browser.installExtension(directory);
  };
  return {
    spike: await install('spike'),
    controlOpen: await install('controlOpen'),
    controlSilent: await install('controlSilent'),
    probe: await install('probe'),
  };
}

export async function serviceWorkerOf(browser: Browser, extensionId: string): Promise<WebWorker> {
  const target = await browser.waitForTarget(
    (candidate) => candidate.type() === 'service_worker' && candidate.url().startsWith(`chrome-extension://${extensionId}/`),
    { timeout: WORKER_TIMEOUT_MS },
  );
  const worker = await target.worker();
  if (worker === null) {
    throw new Error(`Service worker introuvable pour ${extensionId}`);
  }
  return worker;
}

export async function openExtensionPage(browser: Browser, extensionId: string, pathAndQuery: string): Promise<Page> {
  const page = await browser.newPage();
  await page.goto(`chrome-extension://${extensionId}/${pathAndQuery}`, { waitUntil: 'domcontentloaded' });
  return page;
}

/** Requête au service worker du banc depuis une de ses pages : même chemin que le produit. */
export async function callFromPage<K extends SpikeKind>(page: Page, request: RequestOf<K>): Promise<SpikeResponses[K]> {
  const reply: unknown = await page.evaluate((message) => chrome.runtime.sendMessage(message), request);
  if (!isEnvelope(reply)) {
    throw new Error('Réponse du service worker mal formée');
  }
  if (!reply.ok) {
    throw new Error(reply.error);
  }
  // Même protocole que l'extension : la valeur correspond au `kind` demandé.
  return reply.value as SpikeResponses[K];
}

/** Attend la fin d'un scénario de page (`body[data-state=done]`) et lit son rapport JSON. */
export async function readPageReport(page: Page, timeoutMs: number): Promise<unknown> {
  await page.waitForSelector('body[data-state="done"]', { timeout: timeoutMs });
  const text = await page.$eval('#report', (element) => element.textContent ?? '');
  const parsed: unknown = JSON.parse(text);
  return parsed;
}
