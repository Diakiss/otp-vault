/**
 * Référence hors navigateur : coût d'Argon2id / PBKDF2 et robustesse de zxing-wasm sur les PNG.
 * Le .wasm de zxing est fourni depuis node_modules (sinon il serait téléchargé depuis jsDelivr).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { argon2id } from 'hash-wasm';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { sha256Hex } from '../src/shared/digest.ts';
import { FIXTURE_MANIFEST_FILE, type FixtureManifest } from '../src/shared/fixture-manifest.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const FIXTURES = path.join(ROOT, 'out', 'fixtures');
const REPORTS = path.join(ROOT, 'out', 'reports');
const SAMPLES = 3;
const PASSPHRASE = 'phrase de passe factice du banc d\'essai';

interface ArgonParams {
  readonly memoryKiB: number;
  readonly iterations: number;
  readonly parallelism: number;
}

const ARGON_RUNS: readonly ArgonParams[] = [
  { memoryKiB: 19_456, iterations: 2, parallelism: 1 },
  { memoryKiB: 65_536, iterations: 3, parallelism: 4 },
  { memoryKiB: 131_072, iterations: 5, parallelism: 4 },
  { memoryKiB: 262_144, iterations: 3, parallelism: 4 },
  { memoryKiB: 524_288, iterations: 2, parallelism: 4 },
];
const PBKDF2_ITERATIONS = 600_000;

async function medianMs(task: () => Promise<unknown>): Promise<number> {
  await task();
  const samples: number[] = [];
  for (let index = 0; index < SAMPLES; index++) {
    const start = performance.now();
    await task();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  return Math.round(samples[Math.floor(samples.length / 2)] ?? Number.NaN);
}

async function benchKdf(): Promise<Record<string, number>> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const results: Record<string, number> = {};
  for (const params of ARGON_RUNS) {
    const label = `Argon2id m=${params.memoryKiB / 1024}Mio t=${params.iterations} p=${params.parallelism}`;
    results[label] = await medianMs(() => argon2id({
      password: PASSPHRASE, salt, iterations: params.iterations, parallelism: params.parallelism,
      memorySize: params.memoryKiB, hashLength: 32, outputType: 'binary',
    }));
  }
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(PASSPHRASE), 'PBKDF2', false, ['deriveBits']);
  results[`PBKDF2-SHA256 ${PBKDF2_ITERATIONS}`] = await medianMs(() =>
    crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS }, material, 256));
  return results;
}

async function benchZxing(manifest: FixtureManifest): Promise<readonly Record<string, string | number | boolean>[]> {
  const wasmPath = fileURLToPath(import.meta.resolve('zxing-wasm/reader/zxing_reader.wasm'));
  const wasm = await readFile(wasmPath);
  await prepareZXingModule({
    overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) },
    fireImmediately: true,
  });
  const expected = new Map(manifest.fixtures.map((fixture) => [fixture.id, fixture.textSha256]));
  const rows: Record<string, string | number | boolean>[] = [];
  for (const image of manifest.images) {
    const bytes = new Uint8Array(await readFile(path.join(FIXTURES, image.file)));
    const start = performance.now();
    const [first] = await readBarcodes(bytes, { formats: ['QRCode'], tryHarder: true, tryRotate: true, tryDownscale: true, maxNumberOfSymbols: 1 });
    const ms = Math.round(performance.now() - start);
    const ok = first !== undefined && first.isValid && (await sha256Hex(first.text)) === expected.get(image.fixtureId);
    rows.push({ image: image.file, px_par_module: image.pixelsPerModule, lu: ok, ms });
  }
  return rows;
}

async function main(): Promise<void> {
  const manifest: FixtureManifest = JSON.parse(await readFile(path.join(FIXTURES, FIXTURE_MANIFEST_FILE), 'utf8'));
  const kdf = await benchKdf();
  console.log('Dérivation de clé (médiane, ms) :');
  console.table(kdf);
  const zxing = await benchZxing(manifest);
  console.log('zxing-wasm sous Node (décodage PNG inclus) :');
  console.table(zxing);
  await mkdir(REPORTS, { recursive: true });
  const report = { generatedAt: new Date().toISOString(), node: process.version, kdf, zxing };
  await writeFile(path.join(REPORTS, 'node.json'), `${JSON.stringify(report, null, 2)}\n`);
}

await main();
