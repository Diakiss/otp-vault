import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { MAX_MESSAGE_BYTES, readMessage } from '../../../../src/core/import/protobuf-reader.ts';
import { bytesField, fieldKey, fixedField, varint, varintField, WIRE } from '../../../fixtures/protobuf-writer.ts';
import { expectOk } from '../../support/result.ts';

const MAX_UINT64 = 2n ** 64n - 1n;
const MAX_FIELD_NUMBER = 2 ** 29 - 1;

type AnyField =
  | { readonly fieldNumber: number; readonly kind: 'varint'; readonly value: bigint }
  | { readonly fieldNumber: number; readonly kind: 'bytes' | 'fixed32' | 'fixed64'; readonly value: Uint8Array };

function message(values: readonly number[]): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(values);
}

/** Champ comparable par `deepEqual` : le contenu binaire devient un tableau de nombres. */
function plain(field: AnyField): unknown {
  return field.kind === 'varint' ? { ...field } : { ...field, value: Array.from(field.value) };
}

function encode(field: AnyField): number[] {
  switch (field.kind) {
    case 'varint':
      return varintField(field.fieldNumber, field.value);
    case 'bytes':
      return bytesField(field.fieldNumber, field.value);
    case 'fixed32':
      return fixedField(field.fieldNumber, WIRE.fixed32, field.value);
    case 'fixed64':
      return fixedField(field.fieldNumber, WIRE.fixed64, field.value);
  }
}

const fieldNumberArbitrary = fc.integer({ min: 1, max: MAX_FIELD_NUMBER });
const fieldArbitrary: fc.Arbitrary<AnyField> = fc.oneof(
  fc.record({ fieldNumber: fieldNumberArbitrary, kind: fc.constant('varint'), value: fc.bigInt({ min: 0n, max: MAX_UINT64 }) }),
  fc.record({ fieldNumber: fieldNumberArbitrary, kind: fc.constant('bytes'), value: fc.uint8Array({ maxLength: 40 }) }),
  fc.record({ fieldNumber: fieldNumberArbitrary, kind: fc.constant('fixed32'), value: fc.uint8Array({ minLength: 4, maxLength: 4 }) }),
  fc.record({ fieldNumber: fieldNumberArbitrary, kind: fc.constant('fixed64'), value: fc.uint8Array({ minLength: 8, maxLength: 8 }) }),
);

describe('readMessage', () => {
  it('lit l\'exemple de la documentation protobuf : 150 dans le champ 1 s\'écrit 08 96 01', () => {
    assert.deepEqual(expectOk(readMessage(message([0x08, 0x96, 0x01]))), [{ fieldNumber: 1, kind: 'varint', value: 150n }]);
  });

  it('lit chaque nature de champ, dans l\'ordre', () => {
    const fields = expectOk(
      readMessage(
        message([
          ...varintField(1, 150n),
          ...bytesField(2, [0x61, 0x62]),
          ...fixedField(3, WIRE.fixed32, [1, 2, 3, 4]),
          ...fixedField(4, WIRE.fixed64, [1, 2, 3, 4, 5, 6, 7, 8]),
        ]),
      ),
    );
    assert.deepEqual(fields.map(plain), [
      { fieldNumber: 1, kind: 'varint', value: 150n },
      { fieldNumber: 2, kind: 'bytes', value: [0x61, 0x62] },
      { fieldNumber: 3, kind: 'fixed32', value: [1, 2, 3, 4] },
      { fieldNumber: 4, kind: 'fixed64', value: [1, 2, 3, 4, 5, 6, 7, 8] },
    ]);
  });

  it('lit les entiers variables jusqu\'à 64 bits, soit 10 octets', () => {
    for (const value of [0n, 1n, 127n, 128n, 300n, 2n ** 32n, MAX_UINT64]) {
      assert.deepEqual(expectOk(readMessage(message(varintField(1, value)))), [{ fieldNumber: 1, kind: 'varint', value }], String(value));
    }
    assert.equal(varint(MAX_UINT64).length, 10);
  });

  it('accepte un message vide', () => {
    assert.deepEqual(expectOk(readMessage(message([]))), []);
  });

  it('refuse un entier variable de plus de 64 bits', () => {
    const tenthByteTooLarge = [...fieldKey(1, WIRE.varint), ...new Array<number>(9).fill(0xff), 0x02];
    const elevenBytes = [...fieldKey(1, WIRE.varint), ...new Array<number>(10).fill(0xff), 0x01];
    assert.deepEqual(readMessage(message(tenthByteTooLarge)), { ok: false, error: 'entier-variable-invalide' });
    assert.deepEqual(readMessage(message(elevenBytes)), { ok: false, error: 'entier-variable-invalide' });
  });

  it('refuse un message tronqué', () => {
    const truncated = [
      [0x80],
      [...fieldKey(1, WIRE.varint), 0x80],
      [...fieldKey(1, WIRE.lengthDelimited)],
      [...fieldKey(1, WIRE.lengthDelimited), 5, 1, 2],
      [...fieldKey(1, WIRE.fixed32), 1, 2, 3],
      [...fieldKey(1, WIRE.fixed64), 1, 2, 3, 4, 5, 6, 7],
    ];
    for (const values of truncated) {
      assert.deepEqual(readMessage(message(values)), { ok: false, error: 'message-tronque' }, JSON.stringify(values));
    }
  });

  it('refuse un numéro de champ hors de 1 à 2^29 − 1', () => {
    assert.deepEqual(readMessage(message([0x00, 0x00])), { ok: false, error: 'numero-de-champ-invalide' });
    assert.deepEqual(readMessage(message([...fieldKey(MAX_FIELD_NUMBER + 1, WIRE.varint), 0])), {
      ok: false,
      error: 'numero-de-champ-invalide',
    });
    assert.ok(readMessage(message(varintField(MAX_FIELD_NUMBER, 1n))).ok);
  });

  it('refuse les groupes (types 3 et 4) et les types inexistants (6 et 7)', () => {
    for (const wireType of [3, 4, 6, 7]) {
      assert.deepEqual(readMessage(message([...fieldKey(1, wireType), 0])), { ok: false, error: 'type-de-champ-invalide' }, String(wireType));
    }
  });

  it('refuse un message de plus de 8 Kio, et accepte un message de 8 Kio tout juste', () => {
    assert.deepEqual(readMessage(new Uint8Array(MAX_MESSAGE_BYTES + 1)), { ok: false, error: 'message-trop-long' });
    const exactly = message(bytesField(1, new Uint8Array(MAX_MESSAGE_BYTES - 3)));
    assert.equal(exactly.length, MAX_MESSAGE_BYTES);
    assert.ok(readMessage(exactly).ok);
  });

  it('relit à l\'identique des champs quelconques', () => {
    fc.assert(
      fc.property(fc.array(fieldArbitrary, { maxLength: 20 }), (fields) => {
        assert.deepEqual(expectOk(readMessage(message(fields.flatMap(encode)))).map(plain), fields.map(plain));
      }),
    );
  });

  it('ne lève jamais d\'exception, quels que soient les octets reçus', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 512 }), (bytes) => {
        assert.equal(typeof readMessage(Uint8Array.from(bytes)).ok, 'boolean');
      }),
    );
  });
});
