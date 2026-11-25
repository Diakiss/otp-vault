/**
 * Dérivation de la clé de chiffrement de clé (KEK) à partir de la phrase de passe (ADR-0002, ADR-0009).
 */
import { err, ok, type Result } from '../../shared/result.ts';

export const KEY_BYTES = 32;
export const SALT_BYTES = 16;

export interface KdfParameters {
  readonly memoryKiB: number;
  readonly iterations: number;
  readonly parallelism: number;
}

/** Paramètres des nouveaux coffres (ADR-0002) : environ 0,6 s sur un Mac M1 Pro. */
export const CURRENT_KDF_PARAMETERS: KdfParameters = { memoryKiB: 262_144, iterations: 3, parallelism: 4 };

/**
 * Bornes vérifiées à chaque lecture (ADR-0002) : le plancher (RFC 9106, option 2) refuse un coffre dégradé, le
 * plafond refuse un coffre qui saturerait la mémoire.
 */
export const KDF_LIMITS = {
  memoryKiB: { min: 65_536, max: 1_048_576 },
  iterations: { min: 3, max: 10 },
  parallelism: { min: 1, max: 8 },
} as const;

export type KdfParametersError = 'parametres-de-derivation-refuses';

/** Dérivation de la KEK : Argon2id en production (argon2id-kdf.ts), une version rapide dans les tests du service. */
export interface KeyDerivation {
  derive(passphrase: Uint8Array, salt: Uint8Array, parameters: KdfParameters): Promise<Uint8Array<ArrayBuffer>>;
}

export function checkKdfParameters(parameters: KdfParameters): Result<KdfParameters, KdfParametersError> {
  const { memoryKiB, iterations, parallelism } = parameters;
  const accepted =
    isWithin(memoryKiB, KDF_LIMITS.memoryKiB) && isWithin(iterations, KDF_LIMITS.iterations) && isWithin(parallelism, KDF_LIMITS.parallelism);
  return accepted ? ok({ memoryKiB, iterations, parallelism }) : err('parametres-de-derivation-refuses');
}

/**
 * Vrai si `stored` est dominé par `target` : ni plus de mémoire ni plus d'itérations, et moins sur au moins un axe.
 * La parallélisation ne change pas le coût pour l'attaquant : elle est ignorée.
 */
export function isWeakerThan(stored: KdfParameters, target: KdfParameters): boolean {
  const dominated = stored.memoryKiB <= target.memoryKiB && stored.iterations <= target.iterations;
  return dominated && (stored.memoryKiB < target.memoryKiB || stored.iterations < target.iterations);
}

function isWithin(value: number, limits: { readonly min: number; readonly max: number }): boolean {
  return Number.isInteger(value) && value >= limits.min && value <= limits.max;
}
