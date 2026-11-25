import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { equalBytes, wipe } from '../../../src/shared/bytes.ts';
import { isRecordWithKeys, isUnknownArray } from '../../../src/shared/guards.ts';

describe('wipe', () => {
  it('remet à zéro chacun des tampons reçus', () => {
    const first = Uint8Array.from([1, 2, 3]);
    const second = new Uint8Array(8).fill(0xff);
    wipe(first, second);
    assert.deepEqual([...first, ...second], new Array<number>(11).fill(0));
  });
});

describe('equalBytes', () => {
  it('compare longueur et contenu', () => {
    assert.ok(equalBytes(Uint8Array.from([1, 2]), Uint8Array.from([1, 2])));
    assert.ok(equalBytes(new Uint8Array(0), new Uint8Array(0)));
    assert.ok(!equalBytes(Uint8Array.from([1, 2]), Uint8Array.from([1, 3])));
    assert.ok(!equalBytes(Uint8Array.from([1, 2]), Uint8Array.from([1, 2, 0])));
  });
});

describe('isRecordWithKeys', () => {
  it('n\'accepte qu\'un objet ordinaire aux clés exactement attendues', () => {
    assert.ok(isRecordWithKeys({ b: 1, a: 2 }, ['a', 'b']));
    for (const value of [null, undefined, 'a', 1, [], ['a', 'b'], { a: 1 }, { a: 1, b: 2, c: 3 }, JSON.parse('{"a":1,"__proto__":2}') as unknown]) {
      assert.ok(!isRecordWithKeys(value, ['a', 'b']), JSON.stringify(value));
    }
  });
});

describe('isUnknownArray', () => {
  it('reconnaît un tableau, et rien d\'autre', () => {
    assert.ok(isUnknownArray([]));
    assert.ok(!isUnknownArray({ length: 0 }));
  });
});
