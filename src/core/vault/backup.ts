/**
 * Sauvegarde chiffrée du coffre (ADR-0014) : le coffre tel qu'il est stocké, déjà chiffré par la phrase de passe,
 * dans un fichier JSON. Elle est relue aussi strictement que le coffre, puis déchiffrée avec les mêmes briques :
 * Argon2id, AES-256-GCM, et chaque compte revalidé par les règles du domaine.
 */
import { wipe } from '../../shared/bytes.ts';
import { isRecordWithKeys } from '../../shared/guards.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import type { KeyDerivation } from '../crypto/kdf.ts';
import { deriveKeyEncryptionKey, openPayload, unwrapDataKey } from '../crypto/vault-cipher.ts';
import { parseEnvelope, type EnvelopeError, type StoredEnvelope, type VaultEnvelope } from '../crypto/vault-envelope.ts';
import { encodePassphrase } from './passphrase.ts';
import { decodePayload, type VaultAccount } from './vault-payload.ts';

export const BACKUP_FORMAT = 'otp-vault-backup';
export const BACKUP_VERSION = 1;
/** Clés attendues, triées (isRecordWithKeys). */
const BACKUP_KEYS = ['format', 'vault', 'version'];

/** Fichier de sauvegarde, sérialisable en JSON. */
export interface BackupFile {
  readonly format: typeof BACKUP_FORMAT;
  readonly version: typeof BACKUP_VERSION;
  readonly vault: StoredEnvelope;
}

export type BackupError = EnvelopeError | 'phrase-incorrecte' | 'coffre-corrompu';

export function createBackup(vault: StoredEnvelope): BackupFile {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, vault };
}

/** Sauvegarde relue strictement : forme exacte du fichier, puis le coffre qu'il contient, avec les règles du coffre. */
export function parseBackup(value: unknown): Result<VaultEnvelope, EnvelopeError> {
  if (!isRecordWithKeys(value, BACKUP_KEYS) || value['format'] !== BACKUP_FORMAT) {
    return err('coffre-illisible');
  }
  const version = value['version'];
  if (version !== BACKUP_VERSION) {
    return err(typeof version === 'number' ? 'version-non-prise-en-charge' : 'coffre-illisible');
  }
  return parseEnvelope(value['vault']);
}

/**
 * Comptes d'une sauvegarde, déchiffrés avec sa phrase de passe. Aucune limitation des tentatives : qui détient le
 * fichier peut de toute façon essayer des phrases hors ligne. Clés et contenu déchiffré sont effacés après usage.
 */
export async function openBackup(envelope: VaultEnvelope, passphrase: string, kdf: KeyDerivation): Promise<Result<readonly VaultAccount[], BackupError>> {
  const encoded = encodePassphrase(passphrase);
  if (!encoded.ok) {
    // Une sauvegarde n'a pas pu être faite avec une phrase hors des règles : inutile de dériver.
    return err('phrase-incorrecte');
  }
  try {
    const dataKey = await unwrapDataKey(await deriveKeyEncryptionKey(kdf, encoded.value, envelope.header), envelope);
    if (!dataKey.ok) {
      return dataKey;
    }
    try {
      const plaintext = await openPayload(dataKey.value, envelope);
      if (!plaintext.ok) {
        return plaintext;
      }
      try {
        const payload = decodePayload(plaintext.value);
        return payload.ok ? ok(payload.value.accounts) : payload;
      } finally {
        wipe(plaintext.value);
      }
    } finally {
      wipe(dataKey.value);
    }
  } finally {
    wipe(encoded.value);
  }
}
