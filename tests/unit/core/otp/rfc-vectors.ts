/**
 * Vecteurs de test officiels, recopiés du texte des RFC publié par rfc-editor.org.
 * Données publiques de test : aucun vrai secret.
 */
import type { OtpAlgorithm } from '../../../../src/core/otp/otp-parameters.ts';
import { ascii } from '../../support/bytes.ts';

/** RFC 4226, § 5.4 : exemple de troncature dynamique d'une empreinte HMAC-SHA-1 (décalage 0xa). */
export const RFC4226_TRUNCATION_EXAMPLE = {
  hmacHex: '1f8698690e02ca16618550ef7f19da8e945b555a',
  truncated: 0x50ef7f19,
} as const;

/** RFC 4226, annexe D : secret ASCII « 12345678901234567890 », HMAC-SHA-1, codes à 6 chiffres. */
export const RFC4226_SECRET = ascii('12345678901234567890');

export interface Rfc4226Vector {
  readonly counter: bigint;
  /** Tableau 1 : HMAC-SHA-1(secret, compteur). */
  readonly hmacHex: string;
  /** Tableau 2 : valeur tronquée, en décimal. */
  readonly truncated: number;
  readonly hotp: string;
}

export const RFC4226_VECTORS: readonly Rfc4226Vector[] = [
  { counter: 0n, hmacHex: 'cc93cf18508d94934c64b65d8ba7667fb7cde4b0', truncated: 1284755224, hotp: '755224' },
  { counter: 1n, hmacHex: '75a48a19d4cbe100644e8ac1397eea747a2d33ab', truncated: 1094287082, hotp: '287082' },
  { counter: 2n, hmacHex: '0bacb7fa082fef30782211938bc1c5e70416ff44', truncated: 137359152, hotp: '359152' },
  { counter: 3n, hmacHex: '66c28227d03a2d5529262ff016a1e6ef76557ece', truncated: 1726969429, hotp: '969429' },
  { counter: 4n, hmacHex: 'a904c900a64b35909874b33e61c5938a8e15ed1c', truncated: 1640338314, hotp: '338314' },
  { counter: 5n, hmacHex: 'a37e783d7b7233c083d4f62926c7a25f238d0316', truncated: 868254676, hotp: '254676' },
  { counter: 6n, hmacHex: 'bc9cd28561042c83f219324d3c607256c03272ae', truncated: 1918287922, hotp: '287922' },
  { counter: 7n, hmacHex: 'a4fb960c0bc06e1eabb804e5b397cdc4b45596fa', truncated: 82162583, hotp: '162583' },
  { counter: 8n, hmacHex: '1b3c89f65e6c9e883012052823443f048b4332db', truncated: 673399871, hotp: '399871' },
  { counter: 9n, hmacHex: '1637409809a679dc698207310c8c7fc07290d9e5', truncated: 645520489, hotp: '520489' },
];

/**
 * RFC 6238, annexe B : pas de temps X = 30 s, T0 = 0, codes à 8 chiffres.
 * Piège classique : le texte annonce le secret « 12345678901234567890 », mais le tableau vient du code
 * de référence de l'annexe A, qui utilise une graine de 20, 32 ou 64 octets selon l'algorithme.
 */
export const RFC6238_SECRETS: Readonly<Record<OtpAlgorithm, Uint8Array<ArrayBuffer>>> = {
  'SHA-1': ascii('12345678901234567890'),
  'SHA-256': ascii('12345678901234567890123456789012'),
  'SHA-512': ascii('1234567890123456789012345678901234567890123456789012345678901234'),
};
export const RFC6238_PERIOD_SECONDS = 30;
export const RFC6238_DIGITS = 8;

export interface Rfc6238Vector {
  readonly unixSeconds: number;
  /** Colonne « Value of T (hex) ». */
  readonly counterHex: string;
  readonly algorithm: OtpAlgorithm;
  readonly totp: string;
}

export const RFC6238_VECTORS: readonly Rfc6238Vector[] = [
  { unixSeconds: 59, counterHex: '0000000000000001', algorithm: 'SHA-1', totp: '94287082' },
  { unixSeconds: 59, counterHex: '0000000000000001', algorithm: 'SHA-256', totp: '46119246' },
  { unixSeconds: 59, counterHex: '0000000000000001', algorithm: 'SHA-512', totp: '90693936' },
  { unixSeconds: 1111111109, counterHex: '00000000023523EC', algorithm: 'SHA-1', totp: '07081804' },
  { unixSeconds: 1111111109, counterHex: '00000000023523EC', algorithm: 'SHA-256', totp: '68084774' },
  { unixSeconds: 1111111109, counterHex: '00000000023523EC', algorithm: 'SHA-512', totp: '25091201' },
  { unixSeconds: 1111111111, counterHex: '00000000023523ED', algorithm: 'SHA-1', totp: '14050471' },
  { unixSeconds: 1111111111, counterHex: '00000000023523ED', algorithm: 'SHA-256', totp: '67062674' },
  { unixSeconds: 1111111111, counterHex: '00000000023523ED', algorithm: 'SHA-512', totp: '99943326' },
  { unixSeconds: 1234567890, counterHex: '000000000273EF07', algorithm: 'SHA-1', totp: '89005924' },
  { unixSeconds: 1234567890, counterHex: '000000000273EF07', algorithm: 'SHA-256', totp: '91819424' },
  { unixSeconds: 1234567890, counterHex: '000000000273EF07', algorithm: 'SHA-512', totp: '93441116' },
  { unixSeconds: 2000000000, counterHex: '0000000003F940AA', algorithm: 'SHA-1', totp: '69279037' },
  { unixSeconds: 2000000000, counterHex: '0000000003F940AA', algorithm: 'SHA-256', totp: '90698825' },
  { unixSeconds: 2000000000, counterHex: '0000000003F940AA', algorithm: 'SHA-512', totp: '38618901' },
  { unixSeconds: 20000000000, counterHex: '0000000027BC86AA', algorithm: 'SHA-1', totp: '65353130' },
  { unixSeconds: 20000000000, counterHex: '0000000027BC86AA', algorithm: 'SHA-256', totp: '77737706' },
  { unixSeconds: 20000000000, counterHex: '0000000027BC86AA', algorithm: 'SHA-512', totp: '47863826' },
];

export interface Base32Vector {
  readonly plain: string;
  readonly encoded: string;
}

/** RFC 4648, § 10. */
export const RFC4648_BASE32_VECTORS: readonly Base32Vector[] = [
  { plain: '', encoded: '' },
  { plain: 'f', encoded: 'MY======' },
  { plain: 'fo', encoded: 'MZXQ====' },
  { plain: 'foo', encoded: 'MZXW6===' },
  { plain: 'foob', encoded: 'MZXW6YQ=' },
  { plain: 'fooba', encoded: 'MZXW6YTB' },
  { plain: 'foobar', encoded: 'MZXW6YTBOI======' },
];
