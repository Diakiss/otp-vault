import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { CURRENT_KDF_PARAMETERS } from '../../../../src/core/crypto/kdf.ts';
import {
  envelopeAad,
  MAX_PAYLOAD_BYTES,
  parseEnvelope,
  serializeEnvelope,
  type VaultEnvelope,
  type VaultHeader,
} from '../../../../src/core/crypto/vault-envelope.ts';
import { encodeBase64 } from '../../../../src/shared/base64.ts';
import { expectOk } from '../../support/result.ts';

const HEADER: VaultHeader = {
  vaultId: '6f0c2a4e-3b1d-4c5e-9f7a-0123456789ab',
  kdf: CURRENT_KDF_PARAMETERS,
  salt: new Uint8Array(16).fill(7),
};
const ENVELOPE: VaultEnvelope = {
  header: HEADER,
  wrappedDek: { iv: new Uint8Array(12).fill(1), ciphertext: new Uint8Array(48).fill(2) },
  payload: { iv: new Uint8Array(12).fill(3), ciphertext: new Uint8Array(40).fill(4) },
};

function storedEnvelope(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(serializeEnvelope(ENVELOPE))) as Record<string, unknown>;
}

/** Enveloppe stockée dont une valeur est remplacée, ou supprimée si `value` vaut `undefined`. */
function storedWith(path: readonly string[], value: unknown): unknown {
  const stored = storedEnvelope();
  let target = stored;
  for (const key of path.slice(0, -1)) {
    target = target[key] as Record<string, unknown>;
  }
  const last = path.at(-1) ?? '';
  if (value === undefined) {
    Reflect.deleteProperty(target, last);
  } else {
    target[last] = value;
  }
  return stored;
}

function bytesOf(length: number): string {
  return encodeBase64(new Uint8Array(length).fill(5));
}

describe('parseEnvelope', () => {
  it('relit à l\'identique une enveloppe passée par JSON', () => {
    assert.deepEqual(expectOk(parseEnvelope(storedEnvelope())), ENVELOPE);
  });

  it('refuse ce qui n\'est pas une enveloppe', () => {
    const values = [
      null,
      42,
      'texte',
      [],
      {},
      storedWith(['inattendu'], 1),
      storedWith(['payload'], undefined),
      storedWith(['format'], 'autre'),
      JSON.parse('{"__proto__": {}}') as unknown,
    ];
    for (const value of values) {
      assert.deepEqual(parseEnvelope(value), { ok: false, error: 'coffre-illisible' }, JSON.stringify(value));
    }
  });

  it('distingue une version inconnue d\'une version illisible', () => {
    assert.deepEqual(parseEnvelope(storedWith(['version'], 2)), { ok: false, error: 'version-non-prise-en-charge' });
    assert.deepEqual(parseEnvelope(storedWith(['version'], '1')), { ok: false, error: 'coffre-illisible' });
    assert.deepEqual(parseEnvelope(storedWith(['version'], null)), { ok: false, error: 'coffre-illisible' });
  });

  it('refuse des paramètres de dérivation hors limites (ADR-0002)', () => {
    for (const [key, value] of [['memoryKiB', 1024], ['iterations', 11], ['parallelism', 0]] as const) {
      assert.deepEqual(parseEnvelope(storedWith(['kdf', key], value)), { ok: false, error: 'parametres-de-derivation-refuses' }, key);
    }
    assert.deepEqual(parseEnvelope(storedWith(['kdf', 'memoryKiB'], '262144')), { ok: false, error: 'coffre-illisible' });
  });

  it('refuse un identifiant, un algorithme ou des tailles inattendus', () => {
    const cases: readonly (readonly [readonly string[], unknown])[] = [
      [['vaultId'], '6F0C2A4E-3B1D-4C5E-9F7A-0123456789AB'],
      [['vaultId'], '6f0c2a4e-3b1d-1c5e-9f7a-0123456789ab'],
      [['vaultId'], 42],
      [['kdf', 'algorithm'], 'argon2i'],
      [['kdf', 'inattendu'], true],
      [['kdf', 'salt'], bytesOf(15)],
      [['kdf', 'salt'], '@@@@'],
      [['wrappedDek', 'iv'], bytesOf(11)],
      [['wrappedDek', 'ciphertext'], bytesOf(47)],
      [['wrappedDek', 'ciphertext'], bytesOf(49)],
      [['payload', 'ciphertext'], bytesOf(15)],
      [['payload', 'ciphertext'], 'A'.repeat(Math.ceil((MAX_PAYLOAD_BYTES + 16) / 3) * 4 + 4)],
      [['payload', 'iv'], undefined],
      [['payload', 'iv'], 12],
    ];
    for (const [path, value] of cases) {
      assert.deepEqual(parseEnvelope(storedWith(path, value)), { ok: false, error: 'coffre-illisible' }, path.join('.'));
    }
  });

  it('accepte un contenu chiffré de 2 Mio tout juste', () => {
    const largest = storedWith(['payload', 'ciphertext'], bytesOf(MAX_PAYLOAD_BYTES + 16));
    assert.equal(expectOk(parseEnvelope(largest)).payload.ciphertext.length, MAX_PAYLOAD_BYTES + 16);
  });

  it('ne lève jamais d\'exception, quelle que soit la valeur lue', () => {
    fc.assert(
      fc.property(fc.anything(), fc.constantFrom(['vaultId'], ['kdf', 'salt'], ['kdf', 'memoryKiB'], ['wrappedDek'], ['payload', 'iv']), (value, path) => {
        assert.equal(typeof parseEnvelope(value).ok, 'boolean');
        assert.equal(typeof parseEnvelope(storedWith(path, value)).ok, 'boolean');
      }),
    );
  });
});

describe('envelopeAad', () => {
  const text = (header: VaultHeader, part: 'wrappedDek' | 'payload'): string => new TextDecoder().decode(envelopeAad(header, part));

  it('écrit l\'en-tête sous une forme canonique, suivie de la partie chiffrée', () => {
    assert.equal(
      text(HEADER, 'payload'),
      `otp-vault|v1|${HEADER.vaultId}|argon2id|m=262144|t=3|p=4|sel=${encodeBase64(HEADER.salt)}|payload`,
    );
    assert.notEqual(text(HEADER, 'payload'), text(HEADER, 'wrappedDek'));
  });

  it('change dès qu\'un champ de l\'en-tête change', () => {
    const variants: readonly VaultHeader[] = [
      { ...HEADER, vaultId: '6f0c2a4e-3b1d-4c5e-9f7a-0123456789ac' },
      { ...HEADER, kdf: { ...HEADER.kdf, memoryKiB: 131_072 } },
      { ...HEADER, kdf: { ...HEADER.kdf, iterations: 4 } },
      { ...HEADER, kdf: { ...HEADER.kdf, parallelism: 2 } },
      { ...HEADER, salt: new Uint8Array(16).fill(8) },
    ];
    for (const variant of variants) {
      assert.notEqual(text(variant, 'payload'), text(HEADER, 'payload'));
    }
  });
});
