import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkKdfParameters, CURRENT_KDF_PARAMETERS, isWeakerThan, KDF_LIMITS, type KdfParameters } from '../../../../src/core/crypto/kdf.ts';
import { expectOk } from '../../support/result.ts';

const FLOOR: KdfParameters = { memoryKiB: KDF_LIMITS.memoryKiB.min, iterations: KDF_LIMITS.iterations.min, parallelism: KDF_LIMITS.parallelism.min };
const CEILING: KdfParameters = { memoryKiB: KDF_LIMITS.memoryKiB.max, iterations: KDF_LIMITS.iterations.max, parallelism: KDF_LIMITS.parallelism.max };

describe('checkKdfParameters', () => {
  it('accepte les paramètres courants, le plancher et le plafond de l\'ADR-0002', () => {
    assert.deepEqual(CURRENT_KDF_PARAMETERS, { memoryKiB: 262_144, iterations: 3, parallelism: 4 });
    for (const parameters of [CURRENT_KDF_PARAMETERS, FLOOR, CEILING]) {
      assert.deepEqual(expectOk(checkKdfParameters(parameters)), parameters);
    }
  });

  it('refuse chaque axe sous le plancher, au-dessus du plafond, ou non entier', () => {
    const refused: readonly Partial<KdfParameters>[] = [
      { memoryKiB: FLOOR.memoryKiB - 1 },
      { memoryKiB: CEILING.memoryKiB + 1 },
      { iterations: FLOOR.iterations - 1 },
      { iterations: CEILING.iterations + 1 },
      { parallelism: 0 },
      { parallelism: CEILING.parallelism + 1 },
      { memoryKiB: 100_000.5 },
      { iterations: Number.NaN },
    ];
    for (const change of refused) {
      assert.deepEqual(checkKdfParameters({ ...CURRENT_KDF_PARAMETERS, ...change }), { ok: false, error: 'parametres-de-derivation-refuses' }, JSON.stringify(change));
    }
  });

  it('ne garde que les trois paramètres, même si l\'objet reçu en porte d\'autres', () => {
    const withExtra = { ...CURRENT_KDF_PARAMETERS, salt: 'ignoré' };
    assert.deepEqual(expectOk(checkKdfParameters(withExtra)), CURRENT_KDF_PARAMETERS);
  });
});

describe('isWeakerThan', () => {
  it('repère un coffre aux paramètres dominés par les paramètres courants', () => {
    assert.ok(isWeakerThan(FLOOR, CURRENT_KDF_PARAMETERS));
    assert.ok(isWeakerThan({ ...CURRENT_KDF_PARAMETERS, iterations: 2 }, CURRENT_KDF_PARAMETERS));
    assert.ok(isWeakerThan({ ...CURRENT_KDF_PARAMETERS, memoryKiB: 131_072 }, CURRENT_KDF_PARAMETERS));
  });

  it('ignore des paramètres égaux, plus forts, incomparables, ou qui ne diffèrent que par la parallélisation', () => {
    assert.ok(!isWeakerThan(CURRENT_KDF_PARAMETERS, CURRENT_KDF_PARAMETERS));
    assert.ok(!isWeakerThan(CEILING, CURRENT_KDF_PARAMETERS));
    // Incomparables dans les deux sens : plus de mémoire et moins d'itérations, ou l'inverse.
    assert.ok(!isWeakerThan({ memoryKiB: 524_288, iterations: 2, parallelism: 4 }, CURRENT_KDF_PARAMETERS));
    assert.ok(!isWeakerThan({ memoryKiB: 131_072, iterations: 4, parallelism: 4 }, CURRENT_KDF_PARAMETERS));
    assert.ok(!isWeakerThan({ ...CURRENT_KDF_PARAMETERS, parallelism: 1 }, CURRENT_KDF_PARAMETERS));
  });
});
