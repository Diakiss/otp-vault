/**
 * Cycle de vie MV3 : survie de storage.session à l'arrêt du worker, réveil par chrome.alarms,
 * effacement de storage.session au redémarrage du navigateur (storage.local conservé).
 */
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { Browser } from 'puppeteer-core';
import { callFromPage, openExtensionPage, serviceWorkerOf } from './browser-session.ts';

const LOCAL_TOKEN_KEY = 'spikeLocalToken';
const SESSION_TOKEN_KEY = 'spikeToken';
const STOP_SETTLE_MS = 1_000;

export interface SessionSurvivalReport {
  readonly bootBefore: string;
  readonly bootAfter: string;
  readonly workerRestarted: boolean;
  readonly tokenPersisted: boolean;
}

export interface ArmedAlarm {
  readonly armedAt: number;
  readonly bootId: string;
}

export interface AlarmReport {
  readonly armedAt: number;
  readonly firedAt: number | null;
  readonly delaySeconds: number | null;
  /** Vrai si l'alarme a été traitée par une NOUVELLE instance du worker (l'ancienne ayant été arrêtée). */
  readonly wokeStoppedWorker: boolean | null;
}

export interface SeededTokens {
  readonly sessionToken: string;
  readonly localToken: string;
  readonly extensionId: string;
}

export interface RestartReport {
  readonly sameExtensionId: boolean;
  readonly sessionCleared: boolean;
  readonly localPersisted: boolean;
}

async function stopWorker(browser: Browser, extensionId: string): Promise<void> {
  const worker = await serviceWorkerOf(browser, extensionId);
  await worker.close();
  await delay(STOP_SETTLE_MS);
}

export async function checkSessionSurvivesWorkerStop(browser: Browser, spikeId: string): Promise<SessionSurvivalReport> {
  const page = await openExtensionPage(browser, spikeId, 'diagnostics.html');
  try {
    const token = randomUUID();
    const before = await callFromPage(page, { kind: 'session/write', token });
    await stopWorker(browser, spikeId);
    const after = await callFromPage(page, { kind: 'session/read' });
    return {
      bootBefore: before.bootId,
      bootAfter: after.bootId,
      workerRestarted: before.bootId !== after.bootId,
      tokenPersisted: after.token === token,
    };
  } finally {
    await page.close();
  }
}

export async function armAlarmThenStopWorker(browser: Browser, spikeId: string): Promise<ArmedAlarm> {
  const page = await openExtensionPage(browser, spikeId, 'diagnostics.html');
  try {
    const armed = await callFromPage(page, { kind: 'alarm/arm' });
    await page.close();
    await stopWorker(browser, spikeId);
    return armed;
  } finally {
    if (!page.isClosed()) {
      await page.close();
    }
  }
}

export async function readAlarm(browser: Browser, spikeId: string, armed: ArmedAlarm): Promise<AlarmReport> {
  const page = await openExtensionPage(browser, spikeId, 'diagnostics.html');
  try {
    const report = await callFromPage(page, { kind: 'alarm/report' });
    return {
      armedAt: armed.armedAt,
      firedAt: report.firedAt,
      delaySeconds: report.firedAt === null ? null : Math.round((report.firedAt - armed.armedAt) / 100) / 10,
      wokeStoppedWorker: report.firedBootId === null ? null : report.firedBootId !== armed.bootId,
    };
  } finally {
    await page.close();
  }
}

export async function seedPersistenceTokens(browser: Browser, spikeId: string): Promise<SeededTokens> {
  const page = await openExtensionPage(browser, spikeId, 'diagnostics.html');
  try {
    const sessionToken = randomUUID();
    const localToken = randomUUID();
    await callFromPage(page, { kind: 'session/write', token: sessionToken });
    await page.evaluate((key, value) => chrome.storage.local.set({ [key]: value }), LOCAL_TOKEN_KEY, localToken);
    return { sessionToken, localToken, extensionId: spikeId };
  } finally {
    await page.close();
  }
}

export async function checkAfterRestart(browser: Browser, spikeId: string, seeded: SeededTokens): Promise<RestartReport> {
  const page = await openExtensionPage(browser, spikeId, 'diagnostics.html');
  try {
    const stored = await page.evaluate(async (sessionKey, localKey) => {
      const session: Record<string, unknown> = await chrome.storage.session.get(sessionKey);
      const local: Record<string, unknown> = await chrome.storage.local.get(localKey);
      const sessionValue = session[sessionKey];
      const localValue = local[localKey];
      return {
        session: typeof sessionValue === 'string' ? sessionValue : null,
        local: typeof localValue === 'string' ? localValue : null,
      };
    }, SESSION_TOKEN_KEY, LOCAL_TOKEN_KEY);
    return {
      sameExtensionId: spikeId === seeded.extensionId,
      sessionCleared: stored.session === null,
      localPersisted: stored.local === seeded.localToken,
    };
  } finally {
    await page.close();
  }
}
