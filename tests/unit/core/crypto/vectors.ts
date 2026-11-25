/**
 * Vecteurs de test officiels, recopiés de leur source. Données publiques de test : aucun vrai secret.
 */

export interface Argon2Vector {
  readonly iterations: number;
  readonly memoryKiB: number;
  readonly parallelism: number;
  readonly password: string;
  readonly salt: string;
  readonly hashHex: string;
}

/** Argon2id, version 0x13, empreinte de 32 octets : tests de l'implémentation de référence (P-H-C/phc-winner-argon2, src/test.c). */
export const ARGON2ID_REFERENCE_VECTORS: readonly Argon2Vector[] = [
  { iterations: 2, memoryKiB: 2 ** 16, parallelism: 1, password: 'password', salt: 'somesalt', hashHex: '09316115d5cf24ed5a15a31a3ba326e5cf32edc24702987c02b6566f61913cf7' },
  { iterations: 2, memoryKiB: 2 ** 18, parallelism: 1, password: 'password', salt: 'somesalt', hashHex: '78fe1ec91fb3aa5657d72e710854e4c3d9b9198c742f9616c2f085bed95b2e8c' },
  { iterations: 2, memoryKiB: 2 ** 8, parallelism: 1, password: 'password', salt: 'somesalt', hashHex: '9dfeb910e80bad0311fee20f9c0e2b12c17987b4cac90c2ef54d5b3021c68bfe' },
  { iterations: 2, memoryKiB: 2 ** 8, parallelism: 2, password: 'password', salt: 'somesalt', hashHex: '6d093c501fd5999645e0ea3bf620d7b8be7fd2db59c20d9fff9539da2bf57037' },
  { iterations: 1, memoryKiB: 2 ** 16, parallelism: 1, password: 'password', salt: 'somesalt', hashHex: 'f6a5adc1ba723dddef9b5ac1d464e180fcd9dffc9d1cbf76cca2fed795d9ca98' },
  { iterations: 4, memoryKiB: 2 ** 16, parallelism: 1, password: 'password', salt: 'somesalt', hashHex: '9025d48e68ef7395cca9079da4c4ec3affb3c8911fe4f86d1a2520856f63172c' },
  { iterations: 2, memoryKiB: 2 ** 16, parallelism: 1, password: 'differentpassword', salt: 'somesalt', hashHex: '0b84d652cf6b0c4beaef0dfe278ba6a80df6696281d7e0d2891b817d8c458fde' },
  { iterations: 2, memoryKiB: 2 ** 16, parallelism: 1, password: 'password', salt: 'diffsalt', hashHex: 'bdf32b05ccc42eb15d58fd19b1f856b113da1e9a5874fdcc544308565aa8141c' },
];

/** RFC 9106, § 5.3 : Argon2id avec clé secrète et données associées, qui ne servent qu'à valider la référence. */
export const RFC9106_ARGON2ID = {
  password: new Uint8Array(32).fill(0x01),
  salt: new Uint8Array(16).fill(0x02),
  secret: new Uint8Array(8).fill(0x03),
  associatedData: new Uint8Array(12).fill(0x04),
  memoryKiB: 32,
  iterations: 3,
  parallelism: 4,
  tagHex: '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659',
} as const;

export interface GcmVector {
  readonly name: string;
  readonly keyHex: string;
  readonly ivHex: string;
  readonly aadHex: string;
  readonly plaintextHex: string;
  readonly ciphertextHex: string;
  readonly tagHex: string;
}

/** AES-256-GCM : cas de test 15 et 16 de la spécification GCM (McGrew et Viega), repris des tests d'OpenSSL. */
export const GCM_VECTORS: readonly GcmVector[] = [
  {
    name: 'cas 15, sans données associées',
    keyHex: 'feffe9928665731c6d6a8f9467308308feffe9928665731c6d6a8f9467308308',
    ivHex: 'cafebabefacedbaddecaf888',
    aadHex: '',
    plaintextHex:
      'd9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a721c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b391aafd255',
    ciphertextHex:
      '522dc1f099567d07f47f37a32a84427d643a8cdcbfe5c0c97598a2bd2555d1aa8cb08e48590dbb3da7b08b1056828838c5f61e6393ba7a0abcc9f662898015ad',
    tagHex: 'b094dac5d93471bdec1a502270e3cc6c',
  },
  {
    name: 'cas 16, avec données associées',
    keyHex: 'feffe9928665731c6d6a8f9467308308feffe9928665731c6d6a8f9467308308',
    ivHex: 'cafebabefacedbaddecaf888',
    aadHex: 'feedfacedeadbeeffeedfacedeadbeefabaddad2',
    plaintextHex:
      'd9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a721c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b39',
    ciphertextHex:
      '522dc1f099567d07f47f37a32a84427d643a8cdcbfe5c0c97598a2bd2555d1aa8cb08e48590dbb3da7b08b1056828838c5f61e6393ba7a0abcc9f662',
    tagHex: '76fc6ece0f4e1768cddf8853bb2d551b',
  },
];
