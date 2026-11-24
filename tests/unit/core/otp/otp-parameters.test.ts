import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  createTotpParameters,
  DEFAULT_PERIOD_SECONDS,
  MAX_PERIOD_SECONDS,
  MAX_SECRET_BYTES,
  type TotpParametersError,
  type TotpParametersInput,
} from '../../../../src/core/otp/otp-parameters.ts';
import { expectOk } from '../../support/result.ts';

const VALID: TotpParametersInput = {
  secret: new Uint8Array(20).fill(7),
  algorithm: 'SHA-1',
  digits: 6,
  periodSeconds: DEFAULT_PERIOD_SECONDS,
};

/** Erreur obtenue en modifiant un seul champ d'une entrée valide ; `undefined` si elle est acceptée. */
function errorFor(change: Partial<TotpParametersInput>): TotpParametersError | undefined {
  const result = createTotpParameters({ ...VALID, ...change });
  return result.ok ? undefined : result.error;
}

describe('createTotpParameters', () => {
  it('accepte chaque algorithme et chaque nombre de chiffres pris en charge', () => {
    for (const algorithm of ['SHA-1', 'SHA-256', 'SHA-512']) {
      for (const digits of [6, 8]) {
        const parameters = expectOk(createTotpParameters({ ...VALID, algorithm, digits }));
        assert.equal(parameters.algorithm, algorithm);
        assert.equal(parameters.digits, digits);
        assert.equal(parameters.periodSeconds, DEFAULT_PERIOD_SECONDS);
        assert.deepEqual(parameters.secret, VALID.secret);
      }
    }
  });

  it('exige un secret de 1 à 128 octets', () => {
    assert.equal(errorFor({ secret: new Uint8Array(0) }), 'secret-vide');
    assert.equal(errorFor({ secret: new Uint8Array(1) }), undefined);
    assert.equal(errorFor({ secret: new Uint8Array(MAX_SECRET_BYTES) }), undefined);
    assert.equal(errorFor({ secret: new Uint8Array(MAX_SECRET_BYTES + 1) }), 'secret-trop-long');
  });

  it('refuse MD5 et tout nom d\'algorithme non canonique', () => {
    for (const algorithm of ['MD5', 'SHA1', 'sha-1', 'SHA-384', 'HMAC-SHA-1', ' SHA-1', '']) {
      assert.equal(errorFor({ algorithm }), 'algorithme-non-pris-en-charge', JSON.stringify(algorithm));
    }
  });

  it('refuse un nombre de chiffres autre que 6 ou 8', () => {
    for (const digits of [0, 5, 7, 9, 10, -6, 6.5, Number.NaN]) {
      assert.equal(errorFor({ digits }), 'chiffres-non-pris-en-charge', String(digits));
    }
  });

  it('exige une période entière de 1 à 300 s', () => {
    for (const periodSeconds of [1, 60, MAX_PERIOD_SECONDS]) {
      assert.equal(errorFor({ periodSeconds }), undefined, String(periodSeconds));
    }
    for (const periodSeconds of [0, -30, MAX_PERIOD_SECONDS + 1, 29.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.equal(errorFor({ periodSeconds }), 'periode-invalide', String(periodSeconds));
    }
  });

  it('garde une copie privée du secret, même reçu dans un Buffer de Node', () => {
    for (const source of [new Uint8Array(20).fill(1), Buffer.alloc(20, 1)]) {
      const parameters = expectOk(createTotpParameters({ ...VALID, secret: source }));
      source.fill(0);
      assert.deepEqual([...parameters.secret], new Array<number>(20).fill(1));
      assert.equal(Object.getPrototypeOf(parameters.secret), Uint8Array.prototype);
    }
  });

  it('ne lève jamais d\'exception et n\'accepte que les entrées conformes', () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ maxLength: MAX_SECRET_BYTES + 8 }),
        fc.constantFrom('SHA-1', 'SHA-256', 'SHA-512', 'MD5', 'SHA1', 'sha-256', ''),
        fc.oneof(fc.constantFrom(6, 8), fc.integer({ min: -10, max: 20 }), fc.double()),
        fc.oneof(fc.constant(DEFAULT_PERIOD_SECONDS), fc.integer({ min: -10, max: MAX_PERIOD_SECONDS + 10 }), fc.double()),
        (secret, algorithm, digits, periodSeconds) => {
          const conforming =
            secret.length >= 1 &&
            secret.length <= MAX_SECRET_BYTES &&
            ['SHA-1', 'SHA-256', 'SHA-512'].includes(algorithm) &&
            (digits === 6 || digits === 8) &&
            Number.isInteger(periodSeconds) &&
            periodSeconds >= 1 &&
            periodSeconds <= MAX_PERIOD_SECONDS;
          assert.equal(createTotpParameters({ secret, algorithm, digits, periodSeconds }).ok, conforming);
        },
      ),
    );
  });
});
