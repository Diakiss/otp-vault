/**
 * Icône de l'extension (ADR-0013) : un cadenas blanc sur un carré arrondi bleu, dessiné par du code au moment de la
 * construction. Aucun fichier binaire n'entre dans le dépôt, et le dessin est identique à chaque construction.
 */
import { encodePng } from './png.ts';

export const ICON_SIZES = [16, 32, 48, 128] as const;
export type IconSize = (typeof ICON_SIZES)[number];

export type Rgba = readonly [number, number, number, number];

/** Couleur d'accent du thème clair (theme.css), et blanc du cadenas. */
const ACCENT: Rgba = [0x2f, 0x5d, 0x8a, 255];
const WHITE: Rgba = [255, 255, 255, 255];
const TRANSPARENT: Rgba = [0, 0, 0, 0];
/** Échantillons par pixel et par axe : 4 × 4 suffisent à adoucir les bords, même en 16 px. */
const SUPERSAMPLING = 4;

/** Distance signée à un rectangle arrondi centré : négative à l'intérieur. */
function roundedRect(u: number, v: number, center: readonly [number, number], half: readonly [number, number], radius: number): number {
  const dx = Math.abs(u - center[0]) - (half[0] - radius);
  const dy = Math.abs(v - center[1]) - (half[1] - radius);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - radius;
}

/** Couleur au point (u, v) de l'icône, coordonnées de 0 à 1 depuis le coin haut gauche. */
export function iconColor(u: number, v: number): Rgba {
  if (roundedRect(u, v, [0.5, 0.5], [0.5, 0.5], 0.22) > 0) {
    return TRANSPARENT;
  }
  // Anse : demi-anneau au-dessus du corps, prolongé jusqu'à lui.
  const shackleCenter = [0.5, 0.43] as const;
  const distance = Math.hypot(u - shackleCenter[0], v - shackleCenter[1]);
  const inRing = distance <= 0.19 && distance >= 0.12;
  const inShackle = inRing && v <= shackleCenter[1] + 0.05;
  // Corps du cadenas, percé d'un trou de serrure.
  const inBody = roundedRect(u, v, [0.5, 0.63], [0.23, 0.17], 0.05) <= 0;
  const inKeyhole = Math.hypot(u - 0.5, v - 0.6) <= 0.05 || (Math.abs(u - 0.5) <= 0.022 && v >= 0.6 && v <= 0.7);
  if ((inBody && !inKeyhole) || (inShackle && !inBody)) {
    return WHITE;
  }
  return ACCENT;
}

/** Pixels RGBA de l'icône : chaque pixel moyenne SUPERSAMPLING² échantillons, pondérés par leur opacité. */
export function iconPixels(size: number): Uint8Array {
  const pixels = new Uint8Array(size * size * 4);
  const samples = SUPERSAMPLING * SUPERSAMPLING;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let red = 0;
      let green = 0;
      let blue = 0;
      let alpha = 0;
      for (let sy = 0; sy < SUPERSAMPLING; sy += 1) {
        for (let sx = 0; sx < SUPERSAMPLING; sx += 1) {
          const [r, g, b, a] = iconColor((x + (sx + 0.5) / SUPERSAMPLING) / size, (y + (sy + 0.5) / SUPERSAMPLING) / size);
          red += r * a;
          green += g * a;
          blue += b * a;
          alpha += a;
        }
      }
      const offset = (y * size + x) * 4;
      // Couleur moyenne des seuls échantillons visibles : un bord ne s'assombrit pas vers le noir transparent.
      pixels[offset] = alpha === 0 ? 0 : Math.round(red / alpha);
      pixels[offset + 1] = alpha === 0 ? 0 : Math.round(green / alpha);
      pixels[offset + 2] = alpha === 0 ? 0 : Math.round(blue / alpha);
      pixels[offset + 3] = Math.round(alpha / samples);
    }
  }
  return pixels;
}

export function iconPng(size: IconSize): Uint8Array {
  return encodePng(size, size, 'rgba', iconPixels(size));
}
