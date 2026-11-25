/**
 * Lecture stricte de valeurs JSON venues d'un stockage (ADR-0009) : la forme attendue est vérifiée avant tout accès.
 */

/**
 * Objet JSON ordinaire dont les clés sont exactement celles attendues (`keys`, triées). Une clé en trop, y compris
 * `__proto__` créée par JSON.parse, fait refuser l'objet.
 */
export function isRecordWithKeys(value: unknown, keys: readonly string[]): value is Readonly<Record<string, unknown>> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const actual = Object.keys(value).sort();
  return actual.length === keys.length && actual.every((key, index) => key === keys[index]);
}

export function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}
