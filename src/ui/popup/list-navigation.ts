/** Sélection au clavier dans la liste filtrée (ADR-0011) : -1 quand la liste est vide, sinon une ligne valable. */

/** Sélection après une flèche : bornée à la liste, sans boucler d'un bout à l'autre. */
export function moveSelection(current: number, delta: number, count: number): number {
  return clampSelection(current + delta, count);
}

/** Sélection toujours valable quand la liste change : la première ligne au pire, -1 (soit `count - 1`) si elle est vide. */
export function clampSelection(current: number, count: number): number {
  return Math.min(count - 1, Math.max(0, current));
}
