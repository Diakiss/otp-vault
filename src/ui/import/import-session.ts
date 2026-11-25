/**
 * Session de l'assistant d'import (ADR-0008, ADR-0012). Chaque texte lu, depuis un QR ou un lien collé, complète un
 * export Google Authenticator en plusieurs QR ou ajoute un compte `otpauth://`. L'état est immuable et ne dépend
 * d'aucune API du navigateur : il se teste sous Node.
 */
import {
  addToBatch,
  batchAccounts,
  batchProgress,
  isBatchComplete,
  startBatch,
  type BatchError,
  type BatchProgress,
  type BatchState,
} from '../../core/import/batch-assembler.ts';
import { toImportEntry, type ImportEntry, type RawAccount } from '../../core/import/import-entry.ts';
import type { ImportError } from '../../core/import/import-error.ts';
import { parseImportLink } from '../../core/import/import-link.ts';
import { toImportedAccountDto } from '../../messaging/account-dto.ts';
import type { ImportedAccountDto } from '../../messaging/protocol.ts';
import { wipe } from '../../shared/bytes.ts';

export interface ImportSession {
  /** Export Google Authenticator en cours de lecture, s'il y en a un. */
  readonly batch: BatchState | undefined;
  /** Comptes lus un par un, depuis des liens `otpauth://`. */
  readonly singles: readonly RawAccount[];
  /** Textes déjà acceptés : la caméra relit le même QR à chaque image. */
  readonly seen: ReadonlySet<string>;
}

export const EMPTY_SESSION: ImportSession = { batch: undefined, singles: [], seen: new Set() };

export type ReadOutcome =
  | { readonly kind: 'deja-lu' }
  | { readonly kind: 'qr-ajoute'; readonly progress: BatchProgress }
  | { readonly kind: 'compte-ajoute' }
  | { readonly kind: 'refuse'; readonly error: ImportError | BatchError };

export interface ReadStep {
  readonly session: ImportSession;
  readonly outcome: ReadOutcome;
}

/** Ajoute un texte lu à la session. Un texte refusé ou déjà lu laisse la session inchangée. */
export function readText(session: ImportSession, text: string): ReadStep {
  const key = text.trim();
  if (session.seen.has(key)) {
    return { session, outcome: { kind: 'deja-lu' } };
  }
  const link = parseImportLink(key);
  if (!link.ok) {
    return { session, outcome: { kind: 'refuse', error: link.error } };
  }
  const seen = new Set(session.seen).add(key);
  if (link.value.format === 'otpauth') {
    return { session: { ...session, seen, singles: [...session.singles, link.value.account] }, outcome: { kind: 'compte-ajoute' } };
  }
  const { payload } = link.value;
  if (session.batch === undefined) {
    const batch = startBatch(payload);
    return { session: { ...session, seen, batch }, outcome: { kind: 'qr-ajoute', progress: batchProgress(batch) } };
  }
  const batch = addToBatch(session.batch, payload);
  if (!batch.ok) {
    return { session, outcome: { kind: 'refuse', error: batch.error } };
  }
  // Même QR de l'export, encodé autrement : rien de nouveau.
  if (batch.value === session.batch) {
    return { session: { ...session, seen }, outcome: { kind: 'deja-lu' } };
  }
  return { session: { ...session, seen, batch: batch.value }, outcome: { kind: 'qr-ajoute', progress: batchProgress(batch.value) } };
}

/** Progression de l'export en cours, par exemple « 2/3 ». */
export function progressLabel({ received, total }: BatchProgress): string {
  return `${received}/${total}`;
}

/** Progression de l'export en cours de lecture, `undefined` s'il n'y en a pas. */
export function sessionProgress(session: ImportSession): string | undefined {
  return session.batch === undefined ? undefined : progressLabel(batchProgress(session.batch));
}

/** Comptes lus : ceux de l'export, dans l'ordre de ses QR, puis ceux des liens `otpauth://`. */
export function sessionAccounts(session: ImportSession): readonly RawAccount[] {
  return [...(session.batch === undefined ? [] : batchAccounts(session.batch)), ...session.singles];
}

/** L'aperçu attend que l'export en cours soit complet, et au moins un compte lu. */
export function isReadyForPreview(session: ImportSession): boolean {
  const batchDone = session.batch === undefined || isBatchComplete(session.batch);
  return batchDone && sessionAccounts(session).length > 0;
}

/** Lignes de l'aperçu : chaque compte, prêt à importer ou refusé avec son motif (ADR-0008). */
export function previewEntries(session: ImportSession): readonly ImportEntry[] {
  return sessionAccounts(session).map(toImportEntry);
}

/** Sélection initiale : tous les comptes prêts. */
export function defaultSelection(entries: readonly ImportEntry[]): ReadonlySet<number> {
  return new Set(entries.flatMap((entry, index) => (entry.status === 'pret' ? [index] : [])));
}

/** Comptes à envoyer au service worker : ceux qui sont prêts et cochés, dans l'ordre de l'aperçu. */
export function selectedAccounts(entries: readonly ImportEntry[], selection: ReadonlySet<number>): readonly ImportedAccountDto[] {
  return entries.flatMap((entry, index) => (entry.status === 'pret' && selection.has(index) ? [toImportedAccountDto(entry)] : []));
}

/**
 * Efface les secrets lus, une fois l'import terminé ou abandonné : ceux de la session et les copies des lignes de
 * l'aperçu. Les textes lus et les secrets en base64 envoyés sont des chaînes, que JavaScript ne permet pas d'effacer.
 */
export function wipeImport(session: ImportSession, entries: readonly ImportEntry[]): void {
  wipe(...sessionAccounts(session).map(({ secret }) => secret));
  wipe(...entries.flatMap((entry) => (entry.status === 'pret' ? [entry.parameters.secret] : [])));
}
