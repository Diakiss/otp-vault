import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { dynamicTruncate, encodeCounter, generateHotp } from '../../../../src/core/otp/hotp.ts';
import {
  MAX_SECRET_BYTES,
  OTP_ALGORITHMS,
  OTP_DIGITS,
  type HotpParameters,
} from '../../../../src/core/otp/otp-parameters.ts';
import { fromHex } from '../../support/bytes.ts';
import { referenceHotp } from './reference-hotp.ts';
import { RFC4226_SECRET, RFC4226_TRUNCATION_EXAMPLE, RFC4226_VECTORS } from './rfc-vectors.ts';

const MAX_COUNTER = 2n ** 64n - 1n;
const RFC4226_PARAMETERS: HotpParameters = { secret: RFC4226_SECRET, algorithm: 'SHA-1', digits: 6 };
const counterArbitrary = fc.bigInt({ min: 0n, max: MAX_COUNTER });
const parametersArbitrary = fc.record({
  secret: fc.uint8Array({ minLength: 1, maxLength: MAX_SECRET_BYTES }).map((bytes) => Uint8Array.from(bytes)),
  algorithm: fc.constantFrom(...OTP_ALGORITHMS),
  digits: fc.constantFrom(...OTP_DIGITS),
});

describe('encodeCounter', () => {
  it('écrit le compteur sur 8 octets, poids fort en premier', () => {
    assert.deepEqual([...encodeCounter(0x0102030405060708n)], [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual([...encodeCounter(0n)], new Array<number>(8).fill(0));
    assert.deepEqual([...encodeCounter(MAX_COUNTER)], new Array<number>(8).fill(0xff));
  });

  it('se relit à l\'identique avec Buffer.readBigUInt64BE', () => {
    fc.assert(
      fc.property(counterArbitrary, (counter) => {
        assert.equal(Buffer.from(encodeCounter(counter)).readBigUInt64BE(), counter);
      }),
    );
  });

  it('refuse un compteur négatif ou de plus de 64 bits', () => {
    assert.throws(() => encodeCounter(-1n), RangeError);
    assert.throws(() => encodeCounter(MAX_COUNTER + 1n), RangeError);
  });
});

describe('dynamicTruncate', () => {
  it('reproduit l\'exemple de la RFC 4226 (§ 5.4)', () => {
    assert.equal(dynamicTruncate(fromHex(RFC4226_TRUNCATION_EXAMPLE.hmacHex)), RFC4226_TRUNCATION_EXAMPLE.truncated);
  });

  it('donne les valeurs tronquées de la RFC 4226 (annexe D)', () => {
    assert.equal(RFC4226_VECTORS.length, 10);
    for (const { counter, hmacHex, truncated } of RFC4226_VECTORS) {
      assert.equal(dynamicTruncate(fromHex(hmacHex)), truncated, `compteur ${counter.toString()}`);
    }
  });

  it('lit la vue reçue, même placée au milieu d\'un tampon plus grand', () => {
    const hmac = fromHex(RFC4226_TRUNCATION_EXAMPLE.hmacHex);
    const larger = new Uint8Array(hmac.length + 10).fill(0xff);
    larger.set(hmac, 5);
    assert.equal(dynamicTruncate(larger.subarray(5, 5 + hmac.length)), RFC4226_TRUNCATION_EXAMPLE.truncated);
  });

  it('efface le bit de poids fort', () => {
    // Dernier octet nul : décalage 0, donc lecture de 0xffffffff, ramené à 31 bits.
    const hmac = new Uint8Array(20).fill(0xff);
    hmac[19] = 0x00;
    assert.equal(dynamicTruncate(hmac), 0x7fffffff);
  });

  it('refuse une empreinte de moins de 20 octets', () => {
    assert.throws(() => dynamicTruncate(new Uint8Array(19)), RangeError);
  });
});

describe('generateHotp', () => {
  it('donne les 10 codes de la RFC 4226 (annexe D)', async () => {
    for (const { counter, hotp } of RFC4226_VECTORS) {
      assert.equal(await generateHotp(RFC4226_PARAMETERS, counter), hotp, `compteur ${counter.toString()}`);
    }
  });

  it('coïncide avec l\'implémentation de référence, en codes de la longueur demandée', async () => {
    await fc.assert(
      fc.asyncProperty(parametersArbitrary, counterArbitrary, async (parameters, counter) => {
        const code = await generateHotp(parameters, counter);
        assert.equal(code, referenceHotp(parameters.secret, parameters.algorithm, counter, parameters.digits));
        assert.equal(code.length, parameters.digits);
        assert.match(code, /^\d+$/);
      }),
    );
  });

  it('rejette un compteur hors limites', async () => {
    await assert.rejects(generateHotp(RFC4226_PARAMETERS, -1n), RangeError);
    await assert.rejects(generateHotp(RFC4226_PARAMETERS, MAX_COUNTER + 1n), RangeError);
  });
});
