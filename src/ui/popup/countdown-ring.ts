/**
 * Anneau du compte à rebours (ADR-0017) : un cercle dont le trait raccourcit à mesure que le code approche de sa fin.
 * Le trait fait le tour complet ; la part masquée (`stroke-dashoffset`) grandit avec le temps écoulé.
 */

/** Côté du dessin, rayon et circonférence du cercle, en unités de la grille SVG. */
export const RING_SIZE = 20;
export const RING_RADIUS = 8;
export const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Longueur masquée du trait pour la part de temps qui reste, de 0 (tout le tour) à la circonférence (plus rien) ; une
 * part hors de [0, 1] est ramenée à la borne, une part illisible compte pour nulle. Arrondie au centième, pour que le
 * DOM ne change pas à chaque image pour un écart invisible.
 */
export function ringDashOffset(remainingFraction: number): number {
  const fraction = Number.isFinite(remainingFraction) ? Math.min(1, Math.max(0, remainingFraction)) : 0;
  return Math.round(RING_CIRCUMFERENCE * (1 - fraction) * 100) / 100;
}
