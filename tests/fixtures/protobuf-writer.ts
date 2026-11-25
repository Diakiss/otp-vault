/**
 * Écriture protobuf minimale pour fabriquer des données de test, reprise du banc d'essai de la phase 0.
 * Code distinct du lecteur testé (src/core/import/protobuf-reader.ts).
 */

export const WIRE = { varint: 0, fixed64: 1, lengthDelimited: 2, fixed32: 5 } as const;

/** Entier variable ; un négatif est codé en complément à deux sur 64 bits, soit 10 octets. */
export function varint(value: bigint): number[] {
  let remaining = BigInt.asUintN(64, value);
  const bytes: number[] = [];
  while (remaining >= 0x80n) {
    bytes.push(Number((remaining & 0x7fn) | 0x80n));
    remaining >>= 7n;
  }
  bytes.push(Number(remaining));
  return bytes;
}

export function fieldKey(fieldNumber: number, wireType: number): number[] {
  return varint((BigInt(fieldNumber) << 3n) | BigInt(wireType));
}

export function varintField(fieldNumber: number, value: bigint): number[] {
  return [...fieldKey(fieldNumber, WIRE.varint), ...varint(value)];
}

export function bytesField(fieldNumber: number, bytes: Uint8Array | readonly number[]): number[] {
  return [...fieldKey(fieldNumber, WIRE.lengthDelimited), ...varint(BigInt(bytes.length)), ...bytes];
}

export function fixedField(
  fieldNumber: number,
  wireType: typeof WIRE.fixed32 | typeof WIRE.fixed64,
  bytes: Uint8Array | readonly number[],
): number[] {
  return [...fieldKey(fieldNumber, wireType), ...bytes];
}
