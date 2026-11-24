/** Sondes CSP propres aux pages (DOM) : Trusted Types, scripts inline, images, workers. */
import { probeAsync, probeSync } from './csp-probes-core.ts';
import type { ProbeResult } from './protocol.ts';

const SETTLE_DELAY_MS = 60;
const WORKER_TIMEOUT_MS = 1_000;
const ONE_PIXEL_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function uniqueMarker(): string {
  return `spikeMarker${crypto.randomUUID().replaceAll('-', '')}`;
}

function loadImage(source: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(), { once: true });
    image.addEventListener('error', () => reject(new Error('chargement de l\'image refusé')), { once: true });
    image.src = source;
  });
}

function startBlobWorker(): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob(['postMessage("ok")'], { type: 'text/javascript' }));
    const settle = (outcome: () => void): void => {
      URL.revokeObjectURL(url);
      outcome();
    };
    try {
      const worker = new Worker(url);
      const timer = setTimeout(() => settle(() => {
        worker.terminate();
        reject(new Error('aucune réponse du worker'));
      }), WORKER_TIMEOUT_MS);
      worker.addEventListener('message', () => settle(() => {
        clearTimeout(timer);
        worker.terminate();
        resolve();
      }));
      worker.addEventListener('error', (event) => settle(() => {
        event.preventDefault();
        clearTimeout(timer);
        worker.terminate();
        reject(new Error('worker refusé'));
      }));
    } catch (error) {
      settle(() => reject(error));
    }
  });
}

export async function runDomCspProbes(): Promise<ProbeResult[]> {
  return [
    probeSync('trusted-types-innerHTML', 'page', 'bloqué', () => {
      document.createElement('div').innerHTML = '<b>test</b>';
    }),
    await probeAsync('script-inline', 'page', 'bloqué', async () => {
      const marker = uniqueMarker();
      const script = document.createElement('script');
      script.textContent = `globalThis.${marker} = true;`;
      document.head.append(script);
      await delay(SETTLE_DELAY_MS);
      if (Reflect.get(globalThis, marker) !== true) {
        throw new Error('script inline non exécuté');
      }
    }),
    await probeAsync('settimeout-chaine', 'page', 'bloqué', async () => {
      const marker = uniqueMarker();
      setTimeout(`globalThis.${marker} = true;`, 0);
      await delay(SETTLE_DELAY_MS);
      if (Reflect.get(globalThis, marker) !== true) {
        throw new Error('chaîne non évaluée');
      }
    }),
    await probeAsync('image-uri-data', 'page', 'bloqué', () => loadImage(ONE_PIXEL_GIF)),
    await probeAsync('worker-blob', 'page', 'bloqué', () => startBlobWorker()),
  ];
}
