/**
 * Lecteur protobuf minimal, écrit à la main (ADR-0008) : `protobufjs` génère du code par `Function`, ce que la CSP
 * interdit. Il reçoit des données non fiables : chaque lecture est bornée, et toute anomalie devient une erreur
 * typée, jamais une exception.
 */
import { err, ok, type Result } from '../../shared/result.ts';

/** Plafond d'un message : un QR code contient au plus 2 953 octets, et un lien collé est borné à 8 Kio. */
export const MAX_MESSAGE_BYTES = 8 * 1024;
/** Un entier variable de 64 bits tient en 10 octets, dont le dernier ne porte plus qu'un bit. */
const LAST_VARINT_BYTE = 9;
const VARINT_PAYLOAD_BITS = 7;
const VARINT_PAYLOAD_MASK = 0x7f;
const VARINT_CONTINUATION = 0x80;
const MAX_FIELD_NUMBER = 2n ** 29n - 1n;
const WIRE_TYPE_BITS = 3n;
const WIRE_TYPE_MASK = 0x7n;
const WIRE_VARINT = 0;
const WIRE_FIXED64 = 1;
const WIRE_LENGTH_DELIMITED = 2;
const WIRE_FIXED32 = 5;

export type ProtobufError =
  | 'message-trop-long'
  | 'message-tronque'
  | 'entier-variable-invalide'
  | 'numero-de-champ-invalide'
  | 'type-de-champ-invalide';

/** Champ lu sans schéma : l'appelant interprète son numéro et son contenu. */
export type ProtoField =
  | { readonly fieldNumber: number; readonly kind: 'varint'; readonly value: bigint }
  | { readonly fieldNumber: number; readonly kind: 'bytes' | 'fixed32' | 'fixed64'; readonly value: Uint8Array<ArrayBuffer> };

interface Parsed<T> {
  readonly value: T;
  readonly end: number;
}

/**
 * Champs d'un message, dans l'ordre. Les messages imbriqués restent des octets : l'appelant les relit
 * au besoin, ce qui borne la profondeur à ce que le schéma prévoit.
 */
export function readMessage(bytes: Uint8Array<ArrayBuffer>): Result<readonly ProtoField[], ProtobufError> {
  if (bytes.length > MAX_MESSAGE_BYTES) {
    return err('message-trop-long');
  }
  const fields: ProtoField[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    const field = readField(bytes, offset);
    if (!field.ok) {
      return field;
    }
    fields.push(field.value.value);
    offset = field.value.end;
  }
  return ok(fields);
}

function readField(bytes: Uint8Array<ArrayBuffer>, offset: number): Result<Parsed<ProtoField>, ProtobufError> {
  const key = readVarint(bytes, offset);
  if (!key.ok) {
    return key;
  }
  const number = key.value.value >> WIRE_TYPE_BITS;
  if (number < 1n || number > MAX_FIELD_NUMBER) {
    return err('numero-de-champ-invalide');
  }
  const fieldNumber = Number(number);
  const start = key.value.end;
  switch (Number(key.value.value & WIRE_TYPE_MASK)) {
    case WIRE_VARINT: {
      const value = readVarint(bytes, start);
      return value.ok ? ok({ value: { fieldNumber, kind: 'varint', value: value.value.value }, end: value.value.end }) : value;
    }
    case WIRE_FIXED64:
      return readFixed(bytes, fieldNumber, start, 'fixed64');
    case WIRE_LENGTH_DELIMITED:
      return readLengthDelimited(bytes, fieldNumber, start);
    case WIRE_FIXED32:
      return readFixed(bytes, fieldNumber, start, 'fixed32');
    default:
      // 3 et 4 : groupes, abandonnés par protobuf ; 6 et 7 : inexistants.
      return err('type-de-champ-invalide');
  }
}

function readLengthDelimited(
  bytes: Uint8Array<ArrayBuffer>,
  fieldNumber: number,
  offset: number,
): Result<Parsed<ProtoField>, ProtobufError> {
  const length = readVarint(bytes, offset);
  if (!length.ok) {
    return length;
  }
  const start = length.value.end;
  if (length.value.value > BigInt(bytes.length - start)) {
    return err('message-tronque');
  }
  const end = start + Number(length.value.value);
  return ok({ value: { fieldNumber, kind: 'bytes', value: bytes.subarray(start, end) }, end });
}

function readFixed(
  bytes: Uint8Array<ArrayBuffer>,
  fieldNumber: number,
  start: number,
  kind: 'fixed32' | 'fixed64',
): Result<Parsed<ProtoField>, ProtobufError> {
  const end = start + (kind === 'fixed32' ? 4 : 8);
  if (end > bytes.length) {
    return err('message-tronque');
  }
  return ok({ value: { fieldNumber, kind, value: bytes.subarray(start, end) }, end });
}

/** Entier variable (varint) : 7 bits par octet, poids faible en premier, 10 octets au plus. */
function readVarint(bytes: Uint8Array<ArrayBuffer>, offset: number): Result<Parsed<bigint>, ProtobufError> {
  let value = 0n;
  for (let index = 0; ; index += 1) {
    const byte = bytes[offset + index];
    if (byte === undefined) {
      return err('message-tronque');
    }
    if (index === LAST_VARINT_BYTE && byte > 1) {
      return err('entier-variable-invalide');
    }
    value |= BigInt(byte & VARINT_PAYLOAD_MASK) << BigInt(VARINT_PAYLOAD_BITS * index);
    if ((byte & VARINT_CONTINUATION) === 0) {
      return ok({ value, end: offset + index + 1 });
    }
  }
}
