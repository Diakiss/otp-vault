/**
 * Générateur pseudo-aléatoire déterministe (mulberry32) pour des fixtures reproductibles.
 * Ne JAMAIS l'utiliser pour de la cryptographie : le produit utilisera crypto.getRandomValues.
 */
export interface Prng {
  /** Réel uniforme dans [0, 1). */
  next(): number;
  bytes(length: number): Uint8Array;
  /** Loi normale centrée réduite (Box-Muller). */
  gaussian(): number;
}

export function createPrng(seed: number): Prng {
  let state = seed >>> 0;
  let spareGaussian: number | undefined;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };

  const gaussian = (): number => {
    if (spareGaussian !== undefined) {
      const value = spareGaussian;
      spareGaussian = undefined;
      return value;
    }
    let u = 0;
    while (u === 0) {
      u = next();
    }
    const magnitude = Math.sqrt(-2 * Math.log(u));
    const angle = 2 * Math.PI * next();
    spareGaussian = magnitude * Math.sin(angle);
    return magnitude * Math.cos(angle);
  };

  return {
    next,
    gaussian,
    bytes: (length) => Uint8Array.from({ length }, () => Math.floor(next() * 256)),
  };
}
