/**
 * Contrats des rapports du banc d'essai, partagés par l'extension (producteur)
 * et le pilote Node (consommateur). Types uniquement : aucune dépendance DOM ou Chrome.
 */

export type DecoderId = 'natif' | 'zxing';
export type DecoderChoice = 'auto' | DecoderId;
export type UriScheme = 'otpauth-migration' | 'otpauth' | 'autre';

export type KdfRunSpec =
  | { readonly algorithm: 'argon2id'; readonly memoryKiB: number; readonly iterations: number; readonly parallelism: number }
  | { readonly algorithm: 'pbkdf2-sha256'; readonly iterations: number };

export interface KdfRunResult {
  readonly label: string;
  readonly spec: KdfRunSpec;
  /** Premier calcul : inclut la compilation WASM et l'allocation mémoire. */
  readonly warmupMs: number | null;
  readonly samplesMs: readonly number[];
  readonly medianMs: number | null;
  readonly error: string | null;
}

export type ProbeContext = 'page' | 'service-worker';
export type ProbeOutcome = 'bloqué' | 'autorisé';

export interface ProbeResult {
  readonly id: string;
  readonly context: ProbeContext;
  readonly expected: ProbeOutcome;
  readonly observed: ProbeOutcome;
  readonly pass: boolean;
  readonly detail: string;
}

export interface IdleEventRecord {
  readonly state: string;
  readonly at: number;
}

export interface IdleReport {
  readonly state: string;
  readonly detectionIntervalSeconds: number;
  readonly events: readonly IdleEventRecord[];
}

export interface EnvironmentInfo {
  readonly userAgent: string;
  readonly brands: readonly string[];
  readonly fullVersionList: readonly string[];
  readonly platform: string;
  readonly isBrave: boolean;
  readonly extensionId: string;
}

export interface ViolationRecord {
  readonly directive: string;
  readonly blockedUri: string;
  readonly disposition: string;
}

export interface QrImageResult {
  readonly file: string;
  readonly fixtureId: string;
  readonly variant: string;
  readonly pixelsPerModule: number;
  readonly decoder: DecoderId;
  readonly decoded: boolean;
  readonly matchesExpected: boolean;
  readonly ms: number;
  readonly error: string | null;
}

export interface DiagnosticsReport {
  readonly schemaVersion: 1;
  readonly generatedAt: string;
  readonly environment: EnvironmentInfo | null;
  readonly csp: {
    readonly page: readonly ProbeResult[];
    readonly serviceWorker: readonly ProbeResult[];
    readonly violations: readonly ViolationRecord[];
  };
  readonly barcodeDetector: { readonly available: boolean; readonly formats: readonly string[] };
  readonly zxingWarmupMs: number | null;
  readonly qr: readonly QrImageResult[];
  readonly kdf: readonly KdfRunResult[];
  readonly idle: IdleReport | null;
  readonly errors: readonly string[];
}

export interface ScanReport {
  readonly decoderRequested: DecoderChoice;
  readonly decoderUsed: DecoderId | null;
  readonly success: boolean;
  readonly timeToDecodeMs: number | null;
  readonly framesAnalyzed: number;
  readonly averageDecodeMs: number | null;
  readonly video: { readonly width: number; readonly height: number; readonly cameraLabel: string } | null;
  readonly scheme: UriScheme | null;
  readonly textLength: number | null;
  readonly matchedFixtureId: string | null;
  readonly cameraStoppedAfterScan: boolean;
  readonly error: string | null;
}

/** Tentative de contact d'une extension « attaquante » vers une cible. */
export interface ContactAttempt {
  readonly targetId: string;
  readonly channel: 'sendMessage' | 'connect';
  readonly reached: boolean;
  readonly detail: string;
}
