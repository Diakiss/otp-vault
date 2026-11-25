/**
 * Exports en plusieurs QR (ADR-0008) : Google Authenticator répartit les comptes en QR numérotés, qui partagent
 * un identifiant de lot. État immuable : chaque QR lu produit un nouvel état.
 */
import { err, ok, type Result } from '../../shared/result.ts';
import type { RawAccount } from './import-entry.ts';
import type { MigrationPayload } from './migration-payload.ts';

export type BatchError = 'lot-different';

export interface BatchState {
  readonly id: number;
  readonly size: number;
  /** Comptes de chaque QR déjà lu, selon son rang dans le lot. */
  readonly parts: ReadonlyMap<number, readonly RawAccount[]>;
}

export interface BatchProgress {
  readonly received: number;
  readonly total: number;
}

export function startBatch(payload: MigrationPayload): BatchState {
  return { id: payload.batch.id, size: payload.batch.size, parts: new Map([[payload.batch.index, payload.accounts]]) };
}

/** Ajoute un QR du même export. Un QR déjà lu est ignoré ; un QR d'un autre export est refusé. */
export function addToBatch(state: BatchState, payload: MigrationPayload): Result<BatchState, BatchError> {
  const { id, size, index } = payload.batch;
  if (id !== state.id || size !== state.size) {
    return err('lot-different');
  }
  if (state.parts.has(index)) {
    return ok(state);
  }
  return ok({ ...state, parts: new Map(state.parts).set(index, payload.accounts) });
}

/** Progression affichée pendant la lecture, par exemple « 2/3 ». */
export function batchProgress(state: BatchState): BatchProgress {
  return { received: state.parts.size, total: state.size };
}

export function isBatchComplete(state: BatchState): boolean {
  return state.parts.size === state.size;
}

/** Comptes reçus, dans l'ordre des QR du lot. */
export function batchAccounts(state: BatchState): readonly RawAccount[] {
  return Array.from(state.parts.entries())
    .sort(([left], [right]) => left - right)
    .flatMap(([, accounts]) => accounts);
}
