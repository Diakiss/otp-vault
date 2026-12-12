/**
 * Fichier de sauvegarde, côté page (ADR-0014) : nom et contenu du fichier exporté, puis lecture du fichier choisi et
 * envoi au service worker. La page ne vérifie que la taille et le JSON, pour un retour immédiat : seul le service
 * worker relit la sauvegarde strictement, et lui seul la déchiffre.
 */
import type { VaultClient } from '../../messaging/client.ts';
import { MAX_BACKUP_FILE_BYTES } from '../../messaging/page-rules.ts';
import type { BackupFile, ImportSummary, ResponseError } from '../../messaging/protocol.ts';
import { err, ok, type Result } from '../../shared/result.ts';

/** Refus de la page, avant tout envoi au service worker. */
export type BackupFileError = 'fichier-trop-gros' | 'fichier-illisible';

export type BackupImportError = BackupFileError | ResponseError;

/** Ce que la lecture utilise du fichier choisi (un `File`) : sa taille, puis son texte. */
export type BackupSource = Pick<Blob, 'size' | 'text'>;

export const BACKUP_MIME_TYPE = 'application/json';

/** Fichiers proposés par le sélecteur ; un autre fichier reste possible, et il est alors refusé à la lecture. */
export const BACKUP_FILE_ACCEPT = `.json,${BACKUP_MIME_TYPE}`;

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

/** `otp-vault-sauvegarde-AAAA-MM-JJ.json`, à la date locale : les sauvegardes se trient par date. */
export function backupFileName(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  return `otp-vault-sauvegarde-${year}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}.json`;
}

/** JSON indenté : chacun peut ouvrir le fichier et constater qu'il ne contient aucun secret en clair. */
export function serializeBackup(backup: BackupFile): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

/** Fichier choisi, relu en JSON ; trop gros, il n'est même pas lu. */
export async function readBackupFile(file: BackupSource): Promise<Result<unknown, BackupFileError>> {
  if (file.size > MAX_BACKUP_FILE_BYTES) {
    return err('fichier-trop-gros');
  }
  try {
    return ok(JSON.parse(await file.text()) as unknown);
  } catch {
    // Fichier devenu illisible sur le disque, ou contenu qui n'est pas du JSON.
    return err('fichier-illisible');
  }
}

/** Import d'une sauvegarde : la page lit le fichier, le service worker le déchiffre et en fusionne les comptes. */
export async function sendBackupFile(client: VaultClient, file: BackupSource, passphrase: string): Promise<Result<ImportSummary, BackupImportError>> {
  const backup = await readBackupFile(file);
  return backup.ok ? client({ kind: 'backup/import', backup: backup.value, passphrase }) : backup;
}
