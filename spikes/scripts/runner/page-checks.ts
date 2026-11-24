/** Scénarios exécutés par les pages du banc (diagnostic complet, test caméra). */
import type { Browser } from 'puppeteer-core';
import type { DecoderChoice, DiagnosticsReport, ScanReport } from '../../src/shared/report-types.ts';
import { openExtensionPage, readPageReport } from './browser-session.ts';

const DIAGNOSTICS_TIMEOUT_MS = 240_000;
const SCAN_TIMEOUT_MS = 60_000;

// Gardes volontairement superficielles : le producteur partage le même contrat TypeScript.
function isDiagnosticsReport(value: unknown): value is DiagnosticsReport {
  return typeof value === 'object' && value !== null
    && Reflect.get(value, 'schemaVersion') === 1
    && Array.isArray(Reflect.get(value, 'qr'))
    && Array.isArray(Reflect.get(value, 'kdf'));
}

function isScanReport(value: unknown): value is ScanReport {
  return typeof value === 'object' && value !== null
    && typeof Reflect.get(value, 'decoderRequested') === 'string'
    && typeof Reflect.get(value, 'success') === 'boolean';
}

export async function runDiagnosticsPage(browser: Browser, spikeId: string): Promise<DiagnosticsReport> {
  const page = await openExtensionPage(browser, spikeId, 'diagnostics.html?auto=1');
  try {
    const report = await readPageReport(page, DIAGNOSTICS_TIMEOUT_MS);
    if (!isDiagnosticsReport(report)) {
      throw new Error('Rapport de diagnostic invalide');
    }
    return report;
  } finally {
    await page.close();
  }
}

export async function runScanPage(browser: Browser, spikeId: string, decoder: DecoderChoice): Promise<ScanReport> {
  const page = await openExtensionPage(browser, spikeId, `scan.html?auto=1&decoder=${decoder}`);
  try {
    const report = await readPageReport(page, SCAN_TIMEOUT_MS);
    if (!isScanReport(report)) {
      throw new Error('Rapport de scan invalide');
    }
    return report;
  } finally {
    await page.close();
  }
}
