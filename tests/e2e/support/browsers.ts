/**
 * Navigateurs réellement installés, pilotés par Puppeteer avec un profil temporaire isolé (ADR-0005).
 * Chrome ≥ 137 ignore --load-extension : l'extension est installée par le protocole de débogage,
 * ce qui exige `pipe: true` et --enable-unsafe-extension-debugging.
 *
 * Variables d'environnement : E2E_BROWSERS=chrome,brave (sélection), CHROME_PATH, BRAVE_PATH (chemins).
 *
 * Un profil fourni par l'appelant (`temporaryProfile`) survit à la fermeture du navigateur : relancer le navigateur
 * sur ce profil simule un redémarrage. Des extensions supplémentaires (sonde, témoin) peuvent être installées.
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
  /** Identifiants des extensions supplémentaires, dans l'ordre de `LaunchOptions.extraExtensions`. */
  readonly extraExtensionIds: readonly string[];
  /** Ferme le navigateur, puis supprime le profil s'il a été créé pour cette session. Sans effet la seconde fois. */
  close(): Promise<void>;
}

export interface LaunchOptions {
  /** Profil à réutiliser, conservé à la fermeture ; sans lui, un profil temporaire est créé puis supprimé. */
  readonly profileDir?: string;
  /** Dossiers d'extensions installées après l'extension testée. */
  readonly extraExtensions?: readonly string[];
  /** Options de ligne de commande ajoutées, par exemple pour la caméra simulée (`cameraArgs`). */
  readonly extraArgs?: readonly string[];
}

/**
 * Caméra simulée de Chrome : la vidéo .y4m donnée tient lieu de webcam, et l'autorisation d'accès est accordée sans
 * invite. Valable dans Chrome comme dans Brave.
 */
export function cameraArgs(videoFile: string): readonly string[] {
  return ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${videoFile}`];
}

/** Profil temporaire isolé, créé dans le dossier temporaire du système ; seule sa méthode `remove` le supprime. */
export interface TemporaryProfile {
  readonly dir: string;
  remove(): Promise<void>;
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

export async function temporaryProfile(target: BrowserTarget): Promise<TemporaryProfile> {
  const dir = await mkdtemp(path.join(os.tmpdir(), `otp-vault-e2e-${target.id}-`));
  return { dir, remove: () => rm(dir, { recursive: true, force: true }) };
}

export async function launchWithExtension(target: BrowserTarget, extensionDir: string, options: LaunchOptions = {}): Promise<ExtensionSession> {
  // Un profil fourni par l'appelant lui appartient : la session ne le supprime jamais.
  const profile: TemporaryProfile =
    options.profileDir === undefined ? await temporaryProfile(target) : { dir: options.profileDir, remove: () => Promise.resolve() };
  let browser: Browser | undefined;
  try {
    browser = await puppeteer.launch({
      executablePath: target.executablePath,
      headless: true,
      pipe: true,
      enableExtensions: true,
      userDataDir: profile.dir,
      args: ['--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check', ...(options.extraArgs ?? [])],
    });
    const extensionId = await browser.installExtension(extensionDir);
    const extraExtensionIds: string[] = [];
    for (const extraDir of options.extraExtensions ?? []) {
      extraExtensionIds.push(await browser.installExtension(extraDir));
    }
    const launched = browser;
    let closed = false;
    return {
      browser: launched,
      extensionId,
      extraExtensionIds,
      close: async () => {
        if (closed) {
          return;
        }
        closed = true;
        await launched.close();
        await profile.remove();
      },
    };
  } catch (error) {
    await browser?.close();
    await profile.remove();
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
