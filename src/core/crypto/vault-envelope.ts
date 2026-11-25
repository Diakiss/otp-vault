/**
 * Format du coffre stocké (plan initial, § 3 ; ADR-0009). Il est relu depuis un stockage que d'autres pourraient
 * avoir modifié : la lecture est stricte et renvoie un `Result`, jamais une exception. L'intégrité vient d'ailleurs :
 * chaque partie chiffrée authentifie l'en-tête entier (`envelopeAad`).
 */
import { decodeBase64, encodeBase64 } from '../../shared/base64.ts';
import { isRecordWithKeys } from '../../shared/guards.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { IV_BYTES, TAG_BYTES, type SealedBox } from './aead.ts';
import { checkKdfParameters, KEY_BYTES, SALT_BYTES, type KdfParameters } from './kdf.ts';

export const ENVELOPE_FORMAT = 'otp-vault';
export const ENVELOPE_VERSION = 1;
export const KDF_ALGORITHM = 'argon2id';
/** Plafond du contenu : un coffre de 1 000 comptes pèse quelques centaines de Kio. */
export const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;
const WRAPPED_KEY_BYTES = KEY_BYTES + TAG_BYTES;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** Clés attendues, triées (isRecordWithKeys). */
const ENVELOPE_KEYS = ['format', 'kdf', 'payload', 'vaultId', 'version', 'wrappedDek'];
const KDF_KEYS = ['algorithm', 'iterations', 'memoryKiB', 'parallelism', 'salt'];
const BOX_KEYS = ['ciphertext', 'iv'];

export interface VaultHeader {
  /** UUID v4 du coffre, conservé quand la phrase de passe change. */
  readonly vaultId: string;
  readonly kdf: KdfParameters;
  readonly salt: Uint8Array<ArrayBuffer>;
}

export interface VaultEnvelope {
  readonly header: VaultHeader;
  readonly wrappedDek: SealedBox;
  readonly payload: SealedBox;
}

/** Partie chiffrée de l'enveloppe, l'une ou l'autre. */
export type EnvelopePart = 'wrappedDek' | 'payload';

interface StoredBox {
  readonly iv: string;
  readonly ciphertext: string;
}

/** Forme stockée, sérialisable en JSON : les octets y sont en base64. */
export interface StoredEnvelope {
  readonly format: typeof ENVELOPE_FORMAT;
  readonly version: typeof ENVELOPE_VERSION;
  readonly vaultId: string;
  readonly kdf: {
    readonly algorithm: typeof KDF_ALGORITHM;
    readonly memoryKiB: number;
    readonly iterations: number;
    readonly parallelism: number;
    readonly salt: string;
  };
  readonly wrappedDek: StoredBox;
  readonly payload: StoredBox;
}

export type EnvelopeError = 'coffre-illisible' | 'version-non-prise-en-charge' | 'parametres-de-derivation-refuses';

export function serializeEnvelope({ header, wrappedDek, payload }: VaultEnvelope): StoredEnvelope {
  return {
    format: ENVELOPE_FORMAT,
    version: ENVELOPE_VERSION,
    vaultId: header.vaultId,
    kdf: {
      algorithm: KDF_ALGORITHM,
      memoryKiB: header.kdf.memoryKiB,
      iterations: header.kdf.iterations,
      parallelism: header.kdf.parallelism,
      salt: encodeBase64(header.salt),
    },
    wrappedDek: storeBox(wrappedDek),
    payload: storeBox(payload),
  };
}

export function parseEnvelope(value: unknown): Result<VaultEnvelope, EnvelopeError> {
  if (!isRecordWithKeys(value, ENVELOPE_KEYS) || value['format'] !== ENVELOPE_FORMAT) {
    return err('coffre-illisible');
  }
  const version = value['version'];
  if (version !== ENVELOPE_VERSION) {
    return err(typeof version === 'number' ? 'version-non-prise-en-charge' : 'coffre-illisible');
  }
  const vaultId = value['vaultId'];
  const kdf = value['kdf'];
  if (typeof vaultId !== 'string' || !UUID_V4.test(vaultId) || !isRecordWithKeys(kdf, KDF_KEYS) || kdf['algorithm'] !== KDF_ALGORITHM) {
    return err('coffre-illisible');
  }
  const memoryKiB = kdf['memoryKiB'];
  const iterations = kdf['iterations'];
  const parallelism = kdf['parallelism'];
  if (typeof memoryKiB !== 'number' || typeof iterations !== 'number' || typeof parallelism !== 'number') {
    return err('coffre-illisible');
  }
  const parameters = checkKdfParameters({ memoryKiB, iterations, parallelism });
  if (!parameters.ok) {
    return parameters;
  }
  const salt = decodeBounded(kdf['salt'], SALT_BYTES, SALT_BYTES);
  const wrappedDek = readBox(value['wrappedDek'], WRAPPED_KEY_BYTES, WRAPPED_KEY_BYTES);
  const payload = readBox(value['payload'], TAG_BYTES, MAX_PAYLOAD_BYTES + TAG_BYTES);
  if (salt === undefined || wrappedDek === undefined || payload === undefined) {
    return err('coffre-illisible');
  }
  return ok({ header: { vaultId, kdf: parameters.value, salt }, wrappedDek, payload });
}

/**
 * Données associées (AAD) d'une partie chiffrée : l'en-tête sous forme canonique, puis le nom de la partie, pour
 * qu'une partie ne puisse pas prendre la place de l'autre.
 */
export function envelopeAad(header: VaultHeader, part: EnvelopePart): Uint8Array<ArrayBuffer> {
  const { vaultId, kdf, salt } = header;
  const fields = [
    ENVELOPE_FORMAT,
    `v${ENVELOPE_VERSION}`,
    vaultId,
    KDF_ALGORITHM,
    `m=${kdf.memoryKiB}`,
    `t=${kdf.iterations}`,
    `p=${kdf.parallelism}`,
    `sel=${encodeBase64(salt)}`,
    part,
  ];
  return new TextEncoder().encode(fields.join('|'));
}

function storeBox(box: SealedBox): StoredBox {
  return { iv: encodeBase64(box.iv), ciphertext: encodeBase64(box.ciphertext) };
}

function readBox(value: unknown, minBytes: number, maxBytes: number): SealedBox | undefined {
  if (!isRecordWithKeys(value, BOX_KEYS)) {
    return undefined;
  }
  const iv = decodeBounded(value['iv'], IV_BYTES, IV_BYTES);
  const ciphertext = decodeBounded(value['ciphertext'], minBytes, maxBytes);
  return iv !== undefined && ciphertext !== undefined ? { iv, ciphertext } : undefined;
}

/** Octets d'un texte base64, de longueur bornée ; la longueur du texte est vérifiée avant tout décodage. */
function decodeBounded(value: unknown, minBytes: number, maxBytes: number): Uint8Array<ArrayBuffer> | undefined {
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes / 3) * 4) {
    return undefined;
  }
  const bytes = decodeBase64(value);
  return bytes.ok && bytes.value.length >= minBytes && bytes.value.length <= maxBytes ? bytes.value : undefined;
}
