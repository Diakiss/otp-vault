/**
 * Opérations sur des octets sensibles (ADR-0009).
 */

/** Remet à zéro des tampons sensibles. Effort de principe : JavaScript ne garantit pas l'absence d'autres copies. */
export function wipe(...buffers: readonly Uint8Array[]): void {
  for (const buffer of buffers) {
    buffer.fill(0);
  }
}

/**
 * Égalité de deux suites d'octets. Elle n'est pas en temps constant : à réserver aux comparaisons dont la durée ne
 * révèle rien à personne, comme la détection des doublons dans le coffre déverrouillé.
 */
export function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}
