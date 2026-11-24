/** Protocole typé entre les pages du banc d'essai et son service worker (sans dépendance DOM). */
import type { IdleReport, KdfRunResult, KdfRunSpec, ProbeResult } from '../shared/report-types.ts';

export type {
  IdleEventRecord,
  IdleReport,
  KdfRunResult,
  KdfRunSpec,
  ProbeContext,
  ProbeOutcome,
  ProbeResult,
} from '../shared/report-types.ts';

export interface BootInfo {
  readonly bootId: string;
  readonly bootedAt: number;
}

export type SpikeRequest =
  | { readonly kind: 'ping' }
  | { readonly kind: 'session/write'; readonly token: string }
  | { readonly kind: 'session/read' }
  | { readonly kind: 'kdf/bench'; readonly runs: readonly KdfRunSpec[]; readonly samples: number }
  | { readonly kind: 'csp/probe' }
  | { readonly kind: 'idle/report' }
  | { readonly kind: 'alarm/arm' }
  | { readonly kind: 'alarm/report' }
  | { readonly kind: 'external/report' };

export type SpikeKind = SpikeRequest['kind'];
export type RequestOf<K extends SpikeKind> = Extract<SpikeRequest, { readonly kind: K }>;
export type RequestMap = { readonly [K in SpikeKind]: RequestOf<K> };

export interface SpikeResponses {
  readonly 'ping': BootInfo;
  readonly 'session/write': BootInfo;
  readonly 'session/read': BootInfo & { readonly token: string | null };
  readonly 'kdf/bench': { readonly results: readonly KdfRunResult[] };
  readonly 'csp/probe': { readonly probes: readonly ProbeResult[] };
  readonly 'idle/report': IdleReport;
  readonly 'alarm/arm': { readonly armedAt: number; readonly bootId: string };
  readonly 'alarm/report': {
    readonly armedAt: number | null;
    readonly firedAt: number | null;
    /** Instance du worker qui a traité l'alarme : différente de celle de l'armement si le worker a été réveillé. */
    readonly firedBootId: string | null;
  };
  readonly 'external/report': { readonly received: number };
}

export type Envelope<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

const KINDS: ReadonlySet<string> = new Set<SpikeKind>([
  'ping', 'session/write', 'session/read', 'kdf/bench', 'csp/probe',
  'idle/report', 'alarm/arm', 'alarm/report', 'external/report',
]);

const MAX_TOKEN_LENGTH = 128;
const MAX_KDF_SAMPLES = 10;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function isBoundedInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function isKdfRunSpec(value: unknown): value is KdfRunSpec {
  if (!isRecord(value)) {
    return false;
  }
  if (value['algorithm'] === 'argon2id') {
    return isBoundedInteger(value['memoryKiB'], 8, 1_048_576)
      && isBoundedInteger(value['iterations'], 1, 10)
      && isBoundedInteger(value['parallelism'], 1, 8);
  }
  return value['algorithm'] === 'pbkdf2-sha256' && isBoundedInteger(value['iterations'], 1, 5_000_000);
}

/** Validation à la frontière : tout message entrant est `unknown` tant qu'il n'est pas vérifié. */
export function isSpikeRequest(value: unknown): value is SpikeRequest {
  if (!isRecord(value) || typeof value['kind'] !== 'string' || !KINDS.has(value['kind'])) {
    return false;
  }
  switch (value['kind']) {
    case 'session/write':
      return typeof value['token'] === 'string' && value['token'].length <= MAX_TOKEN_LENGTH;
    case 'kdf/bench':
      return Array.isArray(value['runs'])
        && value['runs'].every(isKdfRunSpec)
        && isBoundedInteger(value['samples'], 1, MAX_KDF_SAMPLES);
    default:
      return true;
  }
}

export function isEnvelope(value: unknown): value is Envelope<unknown> {
  if (!isRecord(value)) {
    return false;
  }
  return value['ok'] === true ? 'value' in value : value['ok'] === false && typeof value['error'] === 'string';
}
