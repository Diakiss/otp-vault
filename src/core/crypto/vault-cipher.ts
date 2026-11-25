/**
 * Opérations cryptographiques du coffre (plan initial, § 3 ; ADR-0009). La phrase de passe donne la KEK, qui protège
 * la DEK, qui protège le contenu. Chaque partie chiffrée authentifie l'en-tête entier : modifier l'identifiant, le
 * sel ou les paramètres de dérivation fait échouer le déchiffrement.
 */
import { wipe } from '../../shared/bytes.ts';
import { err, type Result } from '../../shared/result.ts';
import { importAeadKey, openBox, sealBox, type SealedBox } from './aead.ts';
import { KEY_BYTES, SALT_BYTES, type KdfParameters, type KeyDerivation } from './kdf.ts';
import type { RandomSource } from './random.ts';
import { envelopeAad, type VaultEnvelope, type VaultHeader } from './vault-envelope.ts';

const UUID_BYTES = 16;
const UUID_VERSION_BYTE = 6;
const UUID_VARIANT_BYTE = 8;

export type UnwrapError = 'phrase-incorrecte';
export type OpenPayloadError = 'coffre-corrompu';

/** En-tête neuf : sel aléatoire, et identifiant aléatoire, sauf s'il faut garder celui du coffre. */
export function newHeader(random: RandomSource, kdf: KdfParameters, vaultId: string = uuidV4(random)): VaultHeader {
  return { vaultId, kdf, salt: random.bytes(SALT_BYTES) };
}

export function newDataKey(random: RandomSource): Uint8Array<ArrayBuffer> {
  return random.bytes(KEY_BYTES);
}

/** KEK dérivée de la phrase de passe : importée non extractible, ses octets sont aussitôt effacés. */
export async function deriveKeyEncryptionKey(kdf: KeyDerivation, passphrase: Uint8Array, header: VaultHeader): Promise<CryptoKey> {
  const raw = await kdf.derive(passphrase, header.salt, header.kdf);
  try {
    return await importAeadKey(raw);
  } finally {
    wipe(raw);
  }
}

export async function wrapDataKey(
  kek: CryptoKey,
  header: VaultHeader,
  dataKey: Uint8Array<ArrayBuffer>,
  random: RandomSource,
): Promise<SealedBox> {
  return sealBox(kek, dataKey, envelopeAad(header, 'wrappedDek'), random);
}

/** DEK déchiffrée par la KEK. Un échec signifie une phrase incorrecte, ou un en-tête ou une DEK modifiés. */
export async function unwrapDataKey(kek: CryptoKey, envelope: VaultEnvelope): Promise<Result<Uint8Array<ArrayBuffer>, UnwrapError>> {
  const dataKey = await openBox(kek, envelope.wrappedDek, envelopeAad(envelope.header, 'wrappedDek'));
  return dataKey.ok ? dataKey : err('phrase-incorrecte');
}

export async function sealPayload(
  dataKey: Uint8Array<ArrayBuffer>,
  header: VaultHeader,
  plaintext: Uint8Array<ArrayBuffer>,
  random: RandomSource,
): Promise<SealedBox> {
  return sealBox(await importAeadKey(dataKey), plaintext, envelopeAad(header, 'payload'), random);
}

/** Contenu déchiffré par la DEK. Avec une DEK valide, un échec signifie un contenu modifié. */
export async function openPayload(
  dataKey: Uint8Array<ArrayBuffer>,
  envelope: VaultEnvelope,
): Promise<Result<Uint8Array<ArrayBuffer>, OpenPayloadError>> {
  const plaintext = await openBox(await importAeadKey(dataKey), envelope.payload, envelopeAad(envelope.header, 'payload'));
  return plaintext.ok ? plaintext : err('coffre-corrompu');
}

/** UUID version 4 (RFC 9562) tiré de la source d'aléa. */
function uuidV4(random: RandomSource): string {
  const bytes = random.bytes(UUID_BYTES);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  view.setUint8(UUID_VERSION_BYTE, (view.getUint8(UUID_VERSION_BYTE) & 0x0f) | 0x40);
  view.setUint8(UUID_VARIANT_BYTE, (view.getUint8(UUID_VARIANT_BYTE) & 0x3f) | 0x80);
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
