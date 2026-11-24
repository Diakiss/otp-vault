import { argon2id } from 'hash-wasm';
import { describeError } from '../shared/errors.ts';
import type { KdfRunResult, KdfRunSpec } from './protocol.ts';

const BENCH_PASSPHRASE = 'phrase de passe factice du banc d\'essai';
const KEY_LENGTH_BYTES = 32;
const SALT_LENGTH_BYTES = 16;

export function describeKdf(spec: KdfRunSpec): string {
  return spec.algorithm === 'argon2id'
    ? `Argon2id m=${spec.memoryKiB / 1024} Mio t=${spec.iterations} p=${spec.parallelism}`
    : `PBKDF2-SHA256 ${spec.iterations} itérations`;
}

async function deriveOnce(spec: KdfRunSpec, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  switch (spec.algorithm) {
    case 'argon2id':
      return argon2id({
        password: BENCH_PASSPHRASE,
        salt,
        iterations: spec.iterations,
        parallelism: spec.parallelism,
        memorySize: spec.memoryKiB,
        hashLength: KEY_LENGTH_BYTES,
        outputType: 'binary',
      });
    case 'pbkdf2-sha256': {
      const material = await crypto.subtle.importKey(
        'raw', new TextEncoder().encode(BENCH_PASSPHRASE), 'PBKDF2', false, ['deriveBits'],
      );
      const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: spec.iterations }, material, KEY_LENGTH_BYTES * 8,
      );
      return new Uint8Array(bits);
    }
  }
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
    : sorted[middle] ?? 0;
}

async function timed(task: () => Promise<unknown>): Promise<number> {
  const start = performance.now();
  await task();
  return Math.round(performance.now() - start);
}

/** Mesure chaque configuration : un calcul de chauffe, puis `samples` calculs chronométrés. */
export async function runKdfBench(runs: readonly KdfRunSpec[], samples: number): Promise<KdfRunResult[]> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  const results: KdfRunResult[] = [];
  for (const spec of runs) {
    const label = describeKdf(spec);
    try {
      const warmupMs = await timed(() => deriveOnce(spec, salt));
      const samplesMs: number[] = [];
      for (let index = 0; index < samples; index++) {
        samplesMs.push(await timed(() => deriveOnce(spec, salt)));
      }
      results.push({ label, spec, warmupMs, samplesMs, medianMs: median(samplesMs), error: null });
    } catch (error) {
      results.push({ label, spec, warmupMs: null, samplesMs: [], medianMs: null, error: describeError(error) });
    }
  }
  return results;
}
