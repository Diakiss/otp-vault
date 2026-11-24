import type { OtpParametersInput } from './migration-encoder.ts';
import type { Prng } from './prng.ts';

/** Émetteurs fictifs : aucune marque réelle, aucun risque de confusion avec un vrai compte. */
const ISSUERS: readonly string[] = [
  'ExampleMail', 'AcmeCloud', 'DemoBank', 'SampleGit', 'TestHosting',
  'FooChat', 'BarShop', 'BazVPN', 'QuxNotes', 'CorgeCRM',
  'GraultDNS', 'GarplyPay', 'WaldoDrive', 'FredForum', 'PlughTickets',
  'XyzzyStore', 'ThudSocial', 'ZetaPhotos', 'EtaMaps', 'ThetaJobs',
];

const HOTP_INDEX = 6;

/**
 * Comptes réalistes en taille (pire cas dense) : le champ `name` reprend le format
 * « Émetteur:identifiant » que Google Authenticator conserve souvent tel quel.
 */
export function syntheticAccounts(count: number, prng: Prng): OtpParametersInput[] {
  return Array.from({ length: count }, (_, index): OtpParametersInput => {
    const issuer = ISSUERS[index % ISSUERS.length] ?? 'Example';
    const secretLength = index % 7 === 3 ? 10 : index % 5 === 4 ? 32 : 20;
    const isHotp = index === HOTP_INDEX;
    return {
      secret: prng.bytes(secretLength),
      name: `${issuer}:prenom.nom${index + 1}@example.com`,
      issuer,
      algorithm: index % 9 === 8 ? 'SHA256' : 'SHA1',
      digits: 6,
      type: isHotp ? 'HOTP' : 'TOTP',
      counter: isHotp ? 42 : 0,
    };
  });
}

export function singleAccount(prng: Prng): OtpParametersInput {
  return {
    secret: prng.bytes(20),
    name: 'prenom.nom@example.com',
    issuer: 'ExampleMail',
    algorithm: 'SHA1',
    digits: 6,
    type: 'TOTP',
    counter: 0,
  };
}
