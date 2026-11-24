/**
 * Exécute tous les bancs d'essai dans Chrome et Brave (profils temporaires isolés, headless).
 * Usage : node scripts/run-automated.ts [--browser=chrome|brave]
 * Prérequis : npm run fixtures && npm run build
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { Browser } from 'puppeteer-core';
import { describeError } from '../src/shared/errors.ts';
import type { DecoderChoice } from '../src/shared/report-types.ts';
import { BROWSER_TARGETS, installExtensions, launchBrowser, type BrowserTarget, type ExtensionIds } from './runner/browser-session.ts';
import {
  armAlarmThenStopWorker,
  checkAfterRestart,
  checkSessionSurvivesWorkerStop,
  readAlarm,
  seedPersistenceTokens,
  type AlarmReport,
  type RestartReport,
  type SeededTokens,
  type SessionSurvivalReport,
} from './runner/lifecycle-checks.ts';
import { renderMarkdown, type NodeBaseline } from './runner/markdown-report.ts';
import { runDiagnosticsPage, runScanPage } from './runner/page-checks.ts';
import type { BrowserRunReport, ScanRun } from './runner/run-types.ts';
import { runMessagingChecks, type MessagingReport } from './runner/security-checks.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const FIXTURES = path.join(ROOT, 'out', 'fixtures');
const REPORTS = path.join(ROOT, 'out', 'reports');
const PROFILES = path.join(ROOT, 'out', 'profiles');
const DOCS = path.resolve(ROOT, '..', 'docs', 'phase-0');
const DECODERS: readonly DecoderChoice[] = ['auto', 'natif', 'zxing'];
const VIDEOS = { moyen: 'ga-lot-10--ecran-moyen.y4m', difficile: 'ga-lot-10--ecran-difficile.y4m' } as const;
/** Alarme de 30 s + marge : le worker doit être réveillé par l'alarme elle-même. */
const ALARM_WAIT_MS = 36_000;

async function attempt<T>(errors: string[], label: string, task: () => Promise<T>): Promise<T | null> {
  try {
    return await task();
  } catch (error) {
    errors.push(`${label} : ${describeError(error)}`);
    return null;
  }
}

async function runScans(browser: Browser, spikeId: string, video: string, errors: string[]): Promise<ScanRun[]> {
  const runs: ScanRun[] = [];
  for (const decoder of DECODERS) {
    runs.push({ video, decoder, report: await attempt(errors, `scan ${video} (${decoder})`, () => runScanPage(browser, spikeId, decoder)) });
  }
  return runs;
}

interface PhaseAResult {
  readonly version: string;
  readonly ids: ExtensionIds;
  readonly diagnostics: BrowserRunReport['diagnostics'];
  readonly messaging: MessagingReport | null;
  readonly session: SessionSurvivalReport | null;
  readonly alarm: AlarmReport | null;
  readonly seeded: SeededTokens | null;
  readonly scans: readonly ScanRun[];
}

/** Phase A : caméra « écran moyen », diagnostics, surface d'attaque, cycle de vie du worker. */
async function phaseA(target: BrowserTarget, profileDir: string, errors: string[]): Promise<PhaseAResult> {
  const browser = await launchBrowser(target, profileDir, path.join(FIXTURES, VIDEOS.moyen));
  try {
    const version = await browser.version();
    const ids = await installExtensions(browser, DIST);
    const diagnostics = await attempt(errors, 'diagnostics', () => runDiagnosticsPage(browser, ids.spike));
    const messaging = await attempt(errors, 'messagerie', () => runMessagingChecks(browser, ids));
    const session = await attempt(errors, 'session', () => checkSessionSurvivesWorkerStop(browser, ids.spike));
    const armed = await attempt(errors, 'alarme (armement)', () => armAlarmThenStopWorker(browser, ids.spike));
    const scans = await runScans(browser, ids.spike, VIDEOS.moyen, errors);
    let alarm: AlarmReport | null = null;
    if (armed !== null) {
      await delay(Math.max(0, armed.armedAt + ALARM_WAIT_MS - Date.now()));
      alarm = await attempt(errors, 'alarme (lecture)', () => readAlarm(browser, ids.spike, armed));
    }
    const seeded = await attempt(errors, 'préparation du redémarrage', () => seedPersistenceTokens(browser, ids.spike));
    return { version, ids, diagnostics, messaging, session, alarm, seeded, scans };
  } finally {
    await browser.close();
  }
}

/** Phase B : redémarrage sur le même profil, caméra « écran difficile ». */
async function phaseB(target: BrowserTarget, profileDir: string, seeded: SeededTokens | null, errors: string[]): Promise<{ readonly restart: RestartReport | null; readonly scans: readonly ScanRun[] }> {
  const browser = await launchBrowser(target, profileDir, path.join(FIXTURES, VIDEOS.difficile));
  try {
    const ids = await installExtensions(browser, DIST);
    const restart = seeded === null ? null : await attempt(errors, 'redémarrage', () => checkAfterRestart(browser, ids.spike, seeded));
    return { restart, scans: await runScans(browser, ids.spike, VIDEOS.difficile, errors) };
  } finally {
    await browser.close();
  }
}

async function runForBrowser(target: BrowserTarget): Promise<BrowserRunReport> {
  const startedAt = new Date();
  const errors: string[] = [];
  const profileDir = path.join(PROFILES, `${target.id}-${startedAt.getTime()}`);
  await mkdir(profileDir, { recursive: true });
  try {
    const a = await attempt(errors, 'phase A', () => phaseA(target, profileDir, errors));
    const b = await attempt(errors, 'phase B', () => phaseB(target, profileDir, a?.seeded ?? null, errors));
    return {
      browser: target.id,
      label: target.label,
      version: a?.version ?? null,
      startedAt: startedAt.toISOString(),
      durationSeconds: Math.round((Date.now() - startedAt.getTime()) / 1000),
      extensionIds: a?.ids ?? null,
      diagnostics: a?.diagnostics ?? null,
      messaging: a?.messaging ?? null,
      session: a?.session ?? null,
      alarm: a?.alarm ?? null,
      restart: b?.restart ?? null,
      scans: [...(a?.scans ?? []), ...(b?.scans ?? [])],
      errors,
    };
  } finally {
    await rm(profileDir, { recursive: true, force: true });
  }
}

function isNodeBaseline(value: unknown): value is NodeBaseline {
  return typeof value === 'object' && value !== null
    && typeof Reflect.get(value, 'node') === 'string'
    && typeof Reflect.get(value, 'kdf') === 'object';
}

async function readBaseline(): Promise<NodeBaseline | null> {
  try {
    const parsed: unknown = JSON.parse(await readFile(path.join(REPORTS, 'node.json'), 'utf8'));
    return isNodeBaseline(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function readExistingRun(id: BrowserTarget['id']): Promise<BrowserRunReport | null> {
  try {
    const parsed: unknown = JSON.parse(await readFile(path.join(REPORTS, `browser-${id}.json`), 'utf8'));
    // Fichier produit par ce même script : son contenu suit BrowserRunReport.
    return typeof parsed === 'object' && parsed !== null && Reflect.get(parsed, 'browser') === id ? parsed as BrowserRunReport : null;
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  const requested = process.argv.find((arg) => arg.startsWith('--browser='))?.split('=')[1];
  const targets = BROWSER_TARGETS.filter((target) => requested === undefined || target.id === requested);
  if (targets.length === 0) {
    throw new Error(`Navigateur inconnu : ${requested ?? ''}`);
  }
  await mkdir(REPORTS, { recursive: true });
  for (const target of targets) {
    console.log(`▶ ${target.label}…`);
    const run = await runForBrowser(target);
    await writeFile(path.join(REPORTS, `browser-${target.id}.json`), `${JSON.stringify(run, null, 2)}\n`);
    console.log(`  terminé en ${run.durationSeconds} s, ${run.errors.length} erreur(s)${run.errors.length > 0 ? ` :\n  - ${run.errors.join('\n  - ')}` : ''}`);
  }
  const runs = (await Promise.all(BROWSER_TARGETS.map((target) => readExistingRun(target.id))))
    .filter((run): run is BrowserRunReport => run !== null);
  const machine = { cpu: os.cpus()[0]?.model ?? 'inconnu', memoryGb: Math.round(os.totalmem() / 1024 ** 3), os: `${os.type()} ${os.release()}` };
  await mkdir(DOCS, { recursive: true });
  await writeFile(path.join(DOCS, 'resultats-automatises.md'), renderMarkdown(runs, machine, await readBaseline(), new Date()));
  console.log(`Rapport : ${path.relative(path.resolve(ROOT, '..'), path.join(DOCS, 'resultats-automatises.md'))}`);
}

await main();
