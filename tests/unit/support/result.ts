import assert from 'node:assert/strict';
import type { Result } from '../../../src/shared/result.ts';

/** Valeur d'un résultat attendu en succès ; sinon, fait échouer le test en citant l'erreur. */
export function expectOk<T>(result: Result<T, unknown>): T {
  if (!result.ok) {
    assert.fail(`Succès attendu, erreur obtenue : ${JSON.stringify(result.error)}`);
  }
  return result.value;
}
