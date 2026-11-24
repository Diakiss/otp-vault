import type { DecoderChoice, DiagnosticsReport, ScanReport } from '../../src/shared/report-types.ts';
import type { BrowserTarget, ExtensionIds } from './browser-session.ts';
import type { AlarmReport, RestartReport, SessionSurvivalReport } from './lifecycle-checks.ts';
import type { MessagingReport } from './security-checks.ts';

export interface ScanRun {
  readonly video: string;
  readonly decoder: DecoderChoice;
  readonly report: ScanReport | null;
}

export interface BrowserRunReport {
  readonly browser: BrowserTarget['id'];
  readonly label: string;
  readonly version: string | null;
  readonly startedAt: string;
  readonly durationSeconds: number;
  readonly extensionIds: ExtensionIds | null;
  readonly diagnostics: DiagnosticsReport | null;
  readonly messaging: MessagingReport | null;
  readonly session: SessionSurvivalReport | null;
  readonly alarm: AlarmReport | null;
  readonly restart: RestartReport | null;
  readonly scans: readonly ScanRun[];
  readonly errors: readonly string[];
}
