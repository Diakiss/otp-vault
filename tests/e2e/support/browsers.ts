/**
 * Navigateurs réellement installés, pilotés par Puppeteer avec un profil temporaire isolé (ADR-0005).
 * Chrome ≥ 137 ignore --load-extension : l'extension est installée par le protocole de débogage,
 * ce qui exige `pipe: true` et --enable-unsafe-extension-debugging.
 *
 * Variables d'environnement : E2E_BROWSERS=chrome,brave (sélection), CHROME_PATH, BRAVE_PATH (chemins).
 */
import { access, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import puppeteer, { TargetType, type Browser, type WebWorker } from 'puppeteer-core';

export type BrowserId = 'chrome' | 'brave';

export interface BrowserTarget {
  readonly id: BrowserId;
  readonly label: string;
  readonly executablePath: string;
}

export interface ExtensionSession {
  readonly browser: Browser;
  readonly extensionId: string;
  close(): Promise<void>;
}

interface BrowserCandidate {
  readonly label: string;
  readonly pathVariable: string;
  readonly paths: readonly string[];
}

const BROWSER_IDS: readonly BrowserId[] = ['chrome', 'brave'];
const WORKER_TIMEOUT_MS = 15_000;

const CANDIDATES: Readonly<Record<BrowserId, BrowserCandidate>> = {
  chrome: {
    label: 'Google Chrome',
    pathVariable: 'CHROME_PATH',
    paths: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome-stable', '/usr/bin/google-chrome'],
  },
  brave: {
    label: 'Brave',
    pathVariable: 'BRAVE_PATH',
    paths: ['/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', '/usr/bin/brave-browser'],
  },
};

function isBrowserId(value: string): value is BrowserId {
  return (BROWSER_IDS as readonly string[]).includes(value);
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function locate(id: BrowserId): Promise<BrowserTarget | null> {
  const candidate = CANDIDATES[id];
  const override = process.env[candidate.pathVariable];
  for (const file of override === undefined ? candidate.paths : [override]) {
    if (await exists(file)) {
      return { id, label: candidate.label, executablePath: file };
    }
  }
  return null;
}

/** Navigateurs demandés (E2E_BROWSERS) ou, à défaut, tous ceux qui sont installés. Échoue s'il n'y en a aucun. */
export async function installedBrowsers(): Promise<BrowserTarget[]> {
  const raw = process.env['E2E_BROWSERS']?.trim() ?? '';
  const requested = raw === '' ? null : raw.split(',').map((value) => value.trim());
  const unknown = requested?.filter((value) => !isBrowserId(value)) ?? [];
  if (unknown.length > 0) {
    throw new Error(`E2E_BROWSERS : navigateur(s) inconnu(s) ${unknown.join(', ')} (valeurs possibles : ${BROWSER_IDS.join(', ')})`);
  }
  const ids = requested === null ? BROWSER_IDS : BROWSER_IDS.filter((id) => requested.includes(id));
  const found = (await Promise.all(ids.map(locate))).filter((target): target is BrowserTarget => target !== null);
  const missing = ids.filter((id) => !found.some((target) => target.id === id));
  if (requested !== null && missing.length > 0) {
    throw new Error(`Navigateur(s) demandé(s) introuvable(s) : ${missing.join(', ')}`);
  }
  if (found.length === 0) {
    throw new Error('Aucun navigateur compatible trouvé (Chrome ou Brave) : définir CHROME_PATH ou BRAVE_PATH.');
  }
  return found;
}

export async function launchWithExtension(target: BrowserTarget, extensionDir: string): Promise<ExtensionSession> {
  const profileDir = await mkdtemp(path.join(os.tmpdir(), `otp-vault-e2e-${target.id}-`));
  const removeProfile = (): Promise<void> => rm(profileDir, { recursive: true, force: true });
  let browser: Browser | undefined;
  try {
    browser = await puppeteer.launch({
      executablePath: target.executablePath,
      headless: true,
      pipe: true,
      enableExtensions: true,
      userDataDir: profileDir,
      args: ['--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check'],
    });
    const extensionId = await browser.installExtension(extensionDir);
    const launched = browser;
    return {
      browser: launched,
      extensionId,
      close: async () => {
        await launched.close();
        await removeProfile();
      },
    };
  } catch (error) {
    await browser?.close();
    await removeProfile();
    throw error;
  }
}

export async function extensionServiceWorker(browser: Browser, extensionId: string): Promise<WebWorker> {
  const target = await browser.waitForTarget(
    (candidate) => candidate.type() === TargetType.SERVICE_WORKER && candidate.url().startsWith(`chrome-extension://${extensionId}/`),
    { timeout: WORKER_TIMEOUT_MS },
  );
  const worker = await target.worker();
  if (worker === null) {
    throw new Error(`Service worker introuvable pour l'extension ${extensionId}`);
  }
  return worker;
}
