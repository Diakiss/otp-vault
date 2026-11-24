import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  createTotpParameters,
  MAX_PERIOD_SECONDS,
  MAX_SECRET_BYTES,
  OTP_ALGORITHMS,
  OTP_DIGITS,
} from '../../../../src/core/otp/otp-parameters.ts';
import { generateTotp, MAX_INSTANT_MS, totpWindow } from '../../../../src/core/otp/totp.ts';
import { expectOk } from '../../support/result.ts';
import { referenceHotp } from './reference-hotp.ts';
import { RFC6238_DIGITS, RFC6238_PERIOD_SECONDS, RFC6238_SECRETS, RFC6238_VECTORS } from './rfc-vectors.ts';

const MS_PER_SECOND = 1000;
const periodArbitrary = fc.integer({ min: 1, max: MAX_PERIOD_SECONDS });
const instantArbitrary = fc.integer({ min: 0, max: MAX_INSTANT_MS });
const parametersArbitrary = fc
  .record({
    secret: fc.uint8Array({ minLength: 1, maxLength: MAX_SECRET_BYTES }),
    algorithm: fc.constantFrom(...OTP_ALGORITHMS),
    digits: fc.constantFrom(...OTP_DIGITS),
    periodSeconds: periodArbitrary,
  })
  .map((input) => expectOk(createTotpParameters(input)));

describe('totpWindow', () => {
  it('donne la valeur de T de la RFC 6238 (annexe B)', () => {
    for (const { unixSeconds, counterHex } of RFC6238_VECTORS) {
      const { counter } = totpWindow(RFC6238_PERIOD_SECONDS, unixSeconds * MS_PER_SECOND);
      assert.equal(counter, BigInt(`0x${counterHex}`), `${unixSeconds} s`);
    }
  });

  it('inclut le début de la fenêtre et exclut sa fin', () => {
    assert.deepEqual(totpWindow(30, 30_000), { counter: 1n, validFromMs: 30_000, expiresAtMs: 60_000 });
    assert.deepEqual(totpWindow(30, 59_999), { counter: 1n, validFromMs: 30_000, expiresAtMs: 60_000 });
    assert.deepEqual(totpWindow(30, 60_000), { counter: 2n, validFromMs: 60_000, expiresAtMs: 90_000 });
  });

  it('contient toujours l\'instant demandé et commence sur un multiple de la période', () => {
    fc.assert(
      fc.property(periodArbitrary, instantArbitrary, (periodSeconds, nowMs) => {
        const { counter, validFromMs, expiresAtMs } = totpWindow(periodSeconds, nowMs);
        const periodMs = periodSeconds * MS_PER_SECOND;
        assert.ok(validFromMs <= nowMs && nowMs < expiresAtMs);
        assert.equal(expiresAtMs - validFromMs, periodMs);
        assert.equal(validFromMs % periodMs, 0);
        assert.equal(counter, BigInt(validFromMs / periodMs));
      }),
    );
  });

  it('accepte les instants extrêmes que Date sait représenter', () => {
    assert.deepEqual(totpWindow(30, 0), { counter: 0n, validFromMs: 0, expiresAtMs: 30_000 });
    assert.equal(totpWindow(30, MAX_INSTANT_MS).expiresAtMs, MAX_INSTANT_MS + 30_000);
  });

  it('refuse une période ou un instant invalide', () => {
    for (const periodSeconds of [0, MAX_PERIOD_SECONDS + 1, 1.5, Number.NaN]) {
      assert.throws(() => totpWindow(periodSeconds, 0), RangeError, String(periodSeconds));
    }
    for (const nowMs of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, MAX_INSTANT_MS + 1]) {
      assert.throws(() => totpWindow(30, nowMs), RangeError, String(nowMs));
    }
  });
});

describe('generateTotp', () => {
  it('donne les 18 codes de la RFC 6238 (annexe B), avec la clé propre à chaque algorithme', async () => {
    assert.equal(RFC6238_VECTORS.length, 18);
    for (const { unixSeconds, algorithm, totp } of RFC6238_VECTORS) {
      const parameters = expectOk(
        createTotpParameters({
          secret: RFC6238_SECRETS[algorithm],
          algorithm,
          digits: RFC6238_DIGITS,
          periodSeconds: RFC6238_PERIOD_SECONDS,
        }),
      );
      const { code } = await generateTotp(parameters, unixSeconds * MS_PER_SECOND);
      assert.equal(code, totp, `${algorithm} à ${unixSeconds} s`);
    }
  });

  it('renvoie le code avec les bornes de sa fenêtre', async () => {
    const parameters = expectOk(
      createTotpParameters({ secret: RFC6238_SECRETS['SHA-1'], algorithm: 'SHA-1', digits: 8, periodSeconds: 30 }),
    );
    assert.deepEqual(await generateTotp(parameters, 59_000), { code: '94287082', validFromMs: 30_000, expiresAtMs: 60_000 });
  });

  it('équivaut à HOTP appliqué au nombre de périodes écoulées', async () => {
    await fc.assert(
      fc.asyncProperty(parametersArbitrary, instantArbitrary, async (parameters, nowMs) => {
        const { code } = await generateTotp(parameters, nowMs);
        const counter = BigInt(nowMs) / BigInt(parameters.periodSeconds * MS_PER_SECOND);
        assert.equal(code, referenceHotp(parameters.secret, parameters.algorithm, counter, parameters.digits));
      }),
    );
  });

  it('garde le même code d\'un bout à l\'autre de sa fenêtre', async () => {
    const instantWithFullWindow = fc.integer({ min: 0, max: MAX_INSTANT_MS - MAX_PERIOD_SECONDS * MS_PER_SECOND });
    await fc.assert(
      fc.asyncProperty(parametersArbitrary, instantWithFullWindow, async (parameters, nowMs) => {
        const current = await generateTotp(parameters, nowMs);
        const first = await generateTotp(parameters, current.validFromMs);
        const last = await generateTotp(parameters, current.expiresAtMs - 1);
        assert.equal(first.code, current.code);
        assert.equal(last.code, current.code);
      }),
    );
  });

  it('rejette un instant invalide', async () => {
    const parameters = expectOk(
      createTotpParameters({ secret: RFC6238_SECRETS['SHA-1'], algorithm: 'SHA-1', digits: 6, periodSeconds: 30 }),
    );
    await assert.rejects(generateTotp(parameters, -1), RangeError);
  });
});
