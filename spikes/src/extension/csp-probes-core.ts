/**
 * Sondes CSP valables dans une page ET dans le service worker (aucune API DOM).
 * Chaque sonde tente une action et compare le résultat observé à l'attendu.
 */
import { describeError } from '../shared/errors.ts';
import type { ProbeContext, ProbeOutcome, ProbeResult } from './protocol.ts';

/** Plus petit module WebAssembly valide (en-tête seul). */
const EMPTY_WASM_MODULE = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

function toResult(id: string, context: ProbeContext, expected: ProbeOutcome, observed: ProbeOutcome, detail: string): ProbeResult {
  return { id, context, expected, observed, pass: expected === observed, detail };
}

export function probeSync(id: string, context: ProbeContext, expected: ProbeOutcome, action: () => void): ProbeResult {
  try {
    action();
    return toResult(id, context, expected, 'autorisé', 'exécuté sans erreur');
  } catch (error) {
    return toResult(id, context, expected, 'bloqué', describeError(error));
  }
}

export async function probeAsync(
  id: string,
  context: ProbeContext,
  expected: ProbeOutcome,
  action: () => Promise<void>,
): Promise<ProbeResult> {
  try {
    await action();
    return toResult(id, context, expected, 'autorisé', 'exécuté sans erreur');
  } catch (error) {
    return toResult(id, context, expected, 'bloqué', describeError(error));
  }
}

export async function runCoreCspProbes(context: ProbeContext): Promise<ProbeResult[]> {
  return [
    probeSync('eval', context, 'bloqué', () => {
      globalThis.eval('1 + 1');
    }),
    probeSync('new-function', context, 'bloqué', () => {
      new Function('return 1')();
    }),
    // Test sans réseau : seule la CSP (connect-src 'self') peut refuser une URI data:.
    await probeAsync('fetch-uri-data', context, 'bloqué', async () => {
      await fetch('data:text/plain,ok');
    }),
    // Informatif : domaine .invalid jamais résolu, donc aucune requête ne sort même en cas d'échec de la CSP.
    await probeAsync('fetch-domaine-externe', context, 'bloqué', async () => {
      await fetch('https://example.invalid/', { cache: 'no-store' });
    }),
    await probeAsync('fetch-ressource-extension', context, 'autorisé', async () => {
      const response = await fetch(chrome.runtime.getURL('manifest.json'));
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
    }),
    await probeAsync('wasm-compile', context, 'autorisé', async () => {
      await WebAssembly.compile(EMPTY_WASM_MODULE);
    }),
  ];
}
