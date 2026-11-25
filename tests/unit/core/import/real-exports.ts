/**
 * Cinq exports réels, produits par Google Authenticator à partir d'un compte de démonstration dont la clé est
 * publique (article du blog Raspberry Pi sur la double authentification) : aucun vrai secret.
 * Source : fichier example_export.txt du projet open source scito/extract_otp_secrets.
 * Valeurs attendues relevées par un décodeur indépendant (script Python), et non par le code testé.
 */

/** Clé du compte de démonstration, en hexadécimal (7KSQL2JTUDIS5EF65KLMRQIIGY en base32). */
export const DEMO_KEY_HEX = 'faa505e933a0d12e90beea96c8c10836';

export interface RealExportAccount {
  readonly kind: 'totp' | 'hotp';
  readonly name: string;
  readonly issuer: string;
}

export interface RealExport {
  readonly description: string;
  readonly link: string;
  readonly batchId: number;
  readonly accounts: readonly RealExportAccount[];
}

export const REAL_EXPORTS: readonly RealExport[] = [
  {
    description: 'compte TOTP avec émetteur',
    link: 'otpauth-migration://offline?data=CjUKEPqlBekzoNEukL7qlsjBCDYSDnBpQHJhc3BiZXJyeXBpGgtyYXNwYmVycnlwaSABKAEwAhABGAEgACjr4JKK%2B%2F%2F%2F%2F%2F8B',
    batchId: -1320898453,
    accounts: [{ kind: 'totp', name: 'pi@raspberrypi', issuer: 'raspberrypi' }],
  },
  {
    description: 'compte TOTP sans émetteur',
    link: 'otpauth-migration://offline?data=CigKEPqlBekzoNEukL7qlsjBCDYSDnBpQHJhc3BiZXJyeXBpIAEoATACEAEYASAAKLzjp5n4%2F%2F%2F%2F%2FwE%3D',
    batchId: -2094403140,
    accounts: [{ kind: 'totp', name: 'pi@raspberrypi', issuer: '' }],
  },
  {
    description: 'deux comptes dans le même QR',
    link: 'otpauth-migration://offline?data=CigKEPqlBekzoNEukL7qlsjBCDYSDnBpQHJhc3BiZXJyeXBpIAEoATACCjUKEPqlBekzoNEukL7qlsjBCDYSDnBpQHJhc3BiZXJyeXBpGgtyYXNwYmVycnlwaSABKAEwAhABGAEgACiQ7OOa%2Bf%2F%2F%2F%2F8B',
    batchId: -1822886384,
    accounts: [
      { kind: 'totp', name: 'pi@raspberrypi', issuer: '' },
      { kind: 'totp', name: 'pi@raspberrypi', issuer: 'raspberrypi' },
    ],
  },
  {
    description: 'compte HOTP (compteur 4)',
    link: 'otpauth-migration://offline?data=CiUKEPqlBekzoNEukL7qlsjBCDYSCWhvdHAgZGVtbyABKAEwATgEEAEYASAAKNuv15j6%2F%2F%2F%2F%2FwE%3D',
    batchId: -1558849573,
    accounts: [{ kind: 'hotp', name: 'hotp demo', issuer: '' }],
  },
  {
    description: 'nom accentué',
    link: 'otpauth-migration://offline?data=CjYKEPqlBekzoNEukL7qlsjBCDYSHGVuY29kaW5nOiDCv8Okw4TDqcOJPyAoZGVtbykgASgBMAIQARgBIAAorfCurv%2F%2F%2F%2F%2F%2FAQ%3D%3D',
    batchId: -171198419,
    accounts: [{ kind: 'totp', name: 'encoding: ¿äÄéÉ? (demo)', issuer: '' }],
  },
];
