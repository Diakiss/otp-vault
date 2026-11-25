import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  addToBatch,
  batchAccounts,
  batchProgress,
  isBatchComplete,
  startBatch,
  type BatchState,
} from '../../../../src/core/import/batch-assembler.ts';
import type { RawAccount } from '../../../../src/core/import/import-entry.ts';
import type { MigrationPayload } from '../../../../src/core/import/migration-payload.ts';
import { expectOk } from '../../support/result.ts';

function account(name: string): RawAccount {
  return { kind: 'totp', secret: Uint8Array.from([1, 2, 3]), name, issuer: '', algorithm: 'SHA-1', digits: 6, periodSeconds: 30 };
}

function qr(index: number, size: number, names: readonly string[], id = 7): MigrationPayload {
  return { accounts: names.map(account), batch: { size, index, id } };
}

function names(state: BatchState): string[] {
  return batchAccounts(state).map((raw) => raw.name);
}

/** Un export découpé en QR, puis l'ordre de lecture : chaque QR au moins une fois, certains plusieurs fois. */
const scenarioArbitrary = fc
  .array(fc.array(fc.string({ maxLength: 5 }), { minLength: 1, maxLength: 3 }), { minLength: 1, maxLength: 8 })
  .chain((parts) =>
    fc.array(fc.nat({ max: parts.length - 1 }), { maxLength: 5 }).chain((repeats) => {
      const reads = [...parts.keys(), ...repeats];
      return fc.record({ parts: fc.constant(parts), reads: fc.shuffledSubarray(reads, { minLength: reads.length, maxLength: reads.length }) });
    }),
  );

describe('assemblage d\'un export en plusieurs QR', () => {
  it('considère un export d\'un seul QR comme complet dès sa lecture', () => {
    const state = startBatch(qr(0, 1, ['a', 'b']));
    assert.ok(isBatchComplete(state));
    assert.deepEqual(batchProgress(state), { received: 1, total: 1 });
    assert.deepEqual(names(state), ['a', 'b']);
  });

  it('assemble 3 QR lus dans le désordre, en suivant la progression', () => {
    let state = startBatch(qr(2, 3, ['e']));
    assert.deepEqual(batchProgress(state), { received: 1, total: 3 });
    assert.ok(!isBatchComplete(state));
    state = expectOk(addToBatch(state, qr(0, 3, ['a', 'b'])));
    assert.deepEqual(batchProgress(state), { received: 2, total: 3 });
    state = expectOk(addToBatch(state, qr(1, 3, ['c', 'd'])));
    assert.ok(isBatchComplete(state));
    assert.deepEqual(names(state), ['a', 'b', 'c', 'd', 'e']);
  });

  it('ignore un QR déjà lu', () => {
    const state = startBatch(qr(0, 2, ['a']));
    assert.equal(expectOk(addToBatch(state, qr(0, 2, ['a']))), state);
  });

  it('refuse un QR venant d\'un autre export', () => {
    const state = startBatch(qr(0, 2, ['a'], 7));
    assert.deepEqual(addToBatch(state, qr(1, 2, ['b'], 8)), { ok: false, error: 'lot-different' });
    assert.deepEqual(addToBatch(state, qr(1, 3, ['b'], 7)), { ok: false, error: 'lot-different' });
  });

  it('ne modifie jamais l\'état reçu', () => {
    const state = startBatch(qr(0, 2, ['a']));
    expectOk(addToBatch(state, qr(1, 2, ['b'])));
    assert.deepEqual(batchProgress(state), { received: 1, total: 2 });
  });

  it('redonne tous les comptes dans l\'ordre du lot, quels que soient l\'ordre de lecture et les doublons', () => {
    fc.assert(
      fc.property(scenarioArbitrary, ({ parts, reads }) => {
        const [first, ...rest] = reads;
        assert.ok(first !== undefined);
        let state = startBatch(qr(first, parts.length, parts[first] ?? []));
        for (const index of rest) {
          state = expectOk(addToBatch(state, qr(index, parts.length, parts[index] ?? [])));
        }
        assert.ok(isBatchComplete(state));
        assert.deepEqual(names(state), parts.flat());
      }),
    );
  });
});
