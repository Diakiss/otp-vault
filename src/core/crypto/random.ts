/**
 * Source d'aléa cryptographique (ADR-0009). Elle est injectée : les tests l'imposent pour être reproductibles, ou
 * pour rejouer un vecteur de test officiel dont l'IV est fixé.
 */

export interface RandomSource {
  bytes(length: number): Uint8Array<ArrayBuffer>;
}

/** Aléa de WebCrypto : celui de l'extension. */
export const systemRandom: RandomSource = {
  bytes: (length) => crypto.getRandomValues(new Uint8Array(length)),
};
