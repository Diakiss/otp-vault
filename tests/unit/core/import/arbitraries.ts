/** Générateurs fast-check partagés par les tests de l'import. */
import fc from 'fast-check';
import type { FixtureAccount } from '../../../fixtures/migration-encoder.ts';

/**
 * Texte Unicode valide (aucun demi-codet isolé), donc encodable en UTF-8 sans perte. Court, car un graphème
 * composé peut peser une trentaine d'octets et un lien d'import est borné à 8 Kio.
 */
export const textArbitrary = fc.string({ unit: 'grapheme', maxLength: 10 });

export const fixtureAccountArbitrary: fc.Arbitrary<FixtureAccount> = fc.record({
  secret: fc.uint8Array({ minLength: 1, maxLength: 64 }),
  name: textArbitrary,
  issuer: textArbitrary,
  algorithm: fc.constantFrom('SHA1', 'SHA256', 'SHA512', 'MD5'),
  digits: fc.constantFrom(6, 8),
  type: fc.constantFrom('TOTP', 'HOTP'),
  counter: fc.nat({ max: 1_000_000 }),
});

/** Identifiant de lot : n'importe quel entier de 32 bits signé, comme ceux de Google Authenticator. */
export const batchIdArbitrary = fc.integer({ min: -(2 ** 31), max: 2 ** 31 - 1 });
