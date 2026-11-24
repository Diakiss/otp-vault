/** Exécution des tests de la page de diagnostic et construction du rapport. */
import { sha256Hex } from '../shared/digest.ts';
import { describeError } from '../shared/errors.ts';
import type { FixtureImage, FixtureManifest } from '../shared/fixture-manifest.ts';
import type { DiagnosticsReport, KdfRunSpec, QrImageResult, ViolationRecord } from '../shared/report-types.ts';
import { runCoreCspProbes } from './csp-probes-core.ts';
import { runDomCspProbes } from './csp-probes-dom.ts';
import { collectEnvironment } from './environment.ts';
import { loadFixtureImageData, loadFixtureManifest } from './fixtures-client.ts';
import { callServiceWorker } from './messaging-client.ts';
import { createNativeDecoder, createZxingDecoder, nativeSupport, type QrDecoder } from './qr-decoders.ts';

/** Plancher OWASP, option 2 de la RFC 9106, configuration retenue (ADR-0002), alternative PBKDF2. */
const KDF_RUNS: readonly KdfRunSpec[] = [
  { algorithm: 'argon2id', memoryKiB: 19_456, iterations: 2, parallelism: 1 },
  { algorithm: 'argon2id', memoryKiB: 65_536, iterations: 3, parallelism: 4 },
  { algorithm: 'argon2id', memoryKiB: 262_144, iterations: 3, parallelism: 4 },
  { algorithm: 'pbkdf2-sha256', iterations: 600_000 },
];
const KDF_SAMPLES = 3;

const violations: ViolationRecord[] = [];

export function watchCspViolations(): void {
  document.addEventListener('securitypolicyviolation', (event) => {
    violations.push({ directive: event.effectiveDirective, blockedUri: event.blockedURI, disposition: event.disposition });
  });
}

async function decodeOne(image: FixtureImage, data: ImageData, decoder: QrDecoder, expectedSha: string | undefined): Promise<QrImageResult> {
  const base = { file: image.file, fixtureId: image.fixtureId, variant: image.variant, pixelsPerModule: image.pixelsPerModule, decoder: decoder.id };
  const start = performance.now();
  try {
    const text = await decoder.decode(data);
    const ms = Math.round(performance.now() - start);
    const matchesExpected = text !== null && (await sha256Hex(text)) === expectedSha;
    return { ...base, decoded: text !== null, matchesExpected, ms, error: null };
  } catch (error) {
    return { ...base, decoded: false, matchesExpected: false, ms: Math.round(performance.now() - start), error: describeError(error) };
  }
}

async function decodeFixtures(manifest: FixtureManifest, decoders: readonly QrDecoder[]): Promise<QrImageResult[]> {
  const expected = new Map(manifest.fixtures.map((fixture) => [fixture.id, fixture.textSha256]));
  const results: QrImageResult[] = [];
  for (const image of manifest.images) {
    const data = await loadFixtureImageData(image.file);
    for (const decoder of decoders) {
      results.push(await decodeOne(image, data, decoder, expected.get(image.fixtureId)));
    }
  }
  return results;
}

async function warmUp(decoder: QrDecoder, manifest: FixtureManifest): Promise<number | null> {
  const smallest = manifest.images.find((image) => image.fixtureId === 'otpauth-unique' && image.variant === 'net');
  if (smallest === undefined) {
    return null;
  }
  const data = await loadFixtureImageData(smallest.file);
  const start = performance.now();
  await decoder.decode(data);
  return Math.round(performance.now() - start);
}

export async function runDiagnostics(onProgress: (step: string) => void): Promise<DiagnosticsReport> {
  const errors: string[] = [];
  async function settle<T>(label: string, task: () => Promise<T>, fallback: T): Promise<T> {
    onProgress(label);
    try {
      return await task();
    } catch (error) {
      errors.push(`${label} : ${describeError(error)}`);
      return fallback;
    }
  }

  const environment = await settle('Environnement', collectEnvironment, null);
  const page = await settle('CSP (page)', async () => [...await runCoreCspProbes('page'), ...await runDomCspProbes()], []);
  const serviceWorker = await settle('CSP (service worker)', async () => (await callServiceWorker({ kind: 'csp/probe' })).probes, []);
  const barcodeDetector = await settle('BarcodeDetector', nativeSupport, { available: false, formats: [] });
  const manifest = await settle('Fixtures', loadFixtureManifest, null);

  let zxingWarmupMs: number | null = null;
  let qr: QrImageResult[] = [];
  if (manifest !== null) {
    const zxing = createZxingDecoder();
    zxingWarmupMs = await settle('Chargement zxing-wasm', () => warmUp(zxing, manifest), null);
    const native = await settle('Décodeur natif', createNativeDecoder, null);
    const decoders = native === null ? [zxing] : [native, zxing];
    qr = await settle('Décodage des QR synthétiques', () => decodeFixtures(manifest, decoders), []);
  }

  const kdf = await settle('Argon2id / PBKDF2 (service worker)', async () =>
    (await callServiceWorker({ kind: 'kdf/bench', runs: KDF_RUNS, samples: KDF_SAMPLES })).results, []);
  const idle = await settle('API idle', () => callServiceWorker({ kind: 'idle/report' }), null);

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    environment,
    csp: { page, serviceWorker, violations: [...violations] },
    barcodeDetector,
    zxingWarmupMs,
    qr,
    kdf,
    idle,
    errors,
  };
}
