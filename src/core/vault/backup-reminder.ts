/**
 * Rappel de sauvegarde (ADR-0016) : fiche de la dernière sauvegarde exportée, rangée à part du coffre. Elle retient
 * l'empreinte SHA-256 du coffre chiffré tel qu'il a été exporté : tant que le coffre stocké garde la même, la
 * sauvegarde est à jour. Toute réécriture du coffre la change (comptes importés ou supprimés, fusion, phrase de passe
 * changée), car chaque écriture chiffre le contenu sous un IV neuf. Rien n'est déchiffré : le rappel vaut aussi pour
 * un coffre verrouillé.
 */
import { encodeBase64 } from '../../shared/base64.ts';
import { isRecordWithKeys } from '../../shared/guards.ts';
import type { StoredEnvelope } from '../crypto/vault-envelope.ts';
import { decodeBounded } from '../crypto/stored-box.ts';
import type { BackupReminderRepository, Clock } from './ports.ts';

export const BACKUP_REMINDER_FORMAT = 'otp-vault-rappel-sauvegarde';
export const BACKUP_REMINDER_VERSION = 1;
const DIGEST_BYTES = 32;
/** Clés attendues, triées (isRecordWithKeys). */
const RECORD_KEYS = ['exportedAtMs', 'format', 'vaultDigest', 'vaultId', 'version'];

/** État de la sauvegarde du coffre : jamais exportée, à jour, ou périmée depuis une réécriture du coffre. */
export type BackupStatus =
  | { readonly state: 'aucune' }
  | { readonly state: 'a-jour'; readonly exportedAtMs: number }
  | { readonly state: 'perimee'; readonly exportedAtMs: number };

/** Forme stockée : aucune donnée du coffre, seulement son identifiant et l'empreinte de sa forme chiffrée. */
export interface StoredBackupReminder {
  readonly format: typeof BACKUP_REMINDER_FORMAT;
  readonly version: typeof BACKUP_REMINDER_VERSION;
  readonly vaultId: string;
  /** SHA-256, en base64, du coffre chiffré exporté. */
  readonly vaultDigest: string;
  readonly exportedAtMs: number;
}

export interface BackupReminderDependencies {
  readonly repository: BackupReminderRepository;
  readonly clock: Clock;
}

export class BackupReminder {
  readonly #deps: BackupReminderDependencies;

  constructor(dependencies: BackupReminderDependencies) {
    this.#deps = dependencies;
  }

  /** Le coffre vient d'être exporté (ou restauré depuis une sauvegarde équivalente) : il devient la référence. */
  async recordExport(vault: StoredEnvelope): Promise<void> {
    await this.#deps.repository.save({
      format: BACKUP_REMINDER_FORMAT,
      version: BACKUP_REMINDER_VERSION,
      vaultId: vault.vaultId,
      vaultDigest: await vaultDigest(vault),
      exportedAtMs: this.#deps.clock.now(),
    });
  }

  /** État pour le coffre stocké ; une fiche illisible, ou celle d'un autre coffre, vaut « aucune sauvegarde ». */
  async status(vault: StoredEnvelope): Promise<BackupStatus> {
    const record = parseReminder(await this.#deps.repository.load());
    if (record?.vaultId !== vault.vaultId) {
      return { state: 'aucune' };
    }
    const { exportedAtMs } = record;
    return record.vaultDigest === (await vaultDigest(vault)) ? { state: 'a-jour', exportedAtMs } : { state: 'perimee', exportedAtMs };
  }

  remove(): Promise<void> {
    return this.#deps.repository.remove();
  }
}

/**
 * Empreinte du coffre chiffré : SHA-256 de sa forme JSON. Le coffre est toujours relu strictement puis resérialisé
 * avant d'arriver ici : l'ordre de ses clés est celui de `serializeEnvelope`, le même pour l'export et pour l'état.
 */
export async function vaultDigest(vault: StoredEnvelope): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(vault)));
  return encodeBase64(new Uint8Array(digest));
}

/**
 * Lecture stricte : clés exactes, format et version constants, empreinte de 32 octets, date entière positive.
 * L'identifiant n'est pas revalidé : il doit égaler celui d'un coffre déjà relu strictement.
 */
function parseReminder(value: unknown): StoredBackupReminder | undefined {
  if (!isRecordWithKeys(value, RECORD_KEYS) || value['format'] !== BACKUP_REMINDER_FORMAT || value['version'] !== BACKUP_REMINDER_VERSION) {
    return undefined;
  }
  const { vaultId, vaultDigest: digest, exportedAtMs } = value;
  if (typeof vaultId !== 'string' || typeof digest !== 'string' || decodeBounded(digest, DIGEST_BYTES, DIGEST_BYTES) === undefined) {
    return undefined;
  }
  if (typeof exportedAtMs !== 'number' || !Number.isSafeInteger(exportedAtMs) || exportedAtMs < 0) {
    return undefined;
  }
  return { format: BACKUP_REMINDER_FORMAT, version: BACKUP_REMINDER_VERSION, vaultId, vaultDigest: digest, exportedAtMs };
}
