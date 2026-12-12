/**
 * Messages de l'import d'une sauvegarde (ADR-0014). Le protocole n'a aucun code d'erreur propre aux sauvegardes :
 * ceux qui concernent le fichier sont reformulés ici, les autres gardent leur message habituel. S'y ajoutent les
 * refus de la page, avant tout envoi.
 */
import { MAX_ACCOUNTS } from '../../messaging/page-rules.ts';
import type { ImportSummary } from '../../messaging/protocol.ts';
import type { BackupImportError } from '../components/backup-file.ts';
import { responseErrorText } from './error-text.ts';
import { TEXT } from './fr.ts';

type ReformulatedError = Extract<
  BackupImportError,
  | 'fichier-trop-gros'
  | 'fichier-illisible'
  | 'coffre-illisible'
  | 'version-non-prise-en-charge'
  | 'parametres-de-derivation-refuses'
  | 'phrase-incorrecte'
  | 'coffre-corrompu'
  | 'coffre-verrouille'
  | 'trop-de-comptes'
>;

const NOT_A_BACKUP = 'Ce fichier n\'est pas une sauvegarde d\'OTP Vault, ou il est incomplet.';

const BACKUP_IMPORT_ERROR_TEXT: Readonly<Record<ReformulatedError, string>> = {
  'fichier-trop-gros': 'Ce fichier est trop volumineux pour être une sauvegarde d\'OTP Vault.',
  'fichier-illisible': NOT_A_BACKUP,
  'coffre-illisible': NOT_A_BACKUP,
  'version-non-prise-en-charge': 'Cette sauvegarde vient d\'une version plus récente d\'OTP Vault : mettez d\'abord l\'extension à jour.',
  'parametres-de-derivation-refuses':
    'Les paramètres de chiffrement de cette sauvegarde sont refusés : elle a été modifiée, ou vient d\'une version plus récente d\'OTP Vault.',
  'phrase-incorrecte': 'Phrase de passe incorrecte : c\'est celle du coffre au moment de l\'export.',
  'coffre-corrompu': 'Cette sauvegarde est endommagée ou a été modifiée : elle ne peut pas être ouverte.',
  'coffre-verrouille': 'Le coffre est verrouillé : déverrouillez-le depuis l\'icône de l\'extension, puis réessayez.',
  'trop-de-comptes': `Avec cette sauvegarde, le coffre dépasserait ${MAX_ACCOUNTS} comptes : rien n'a été importé.`,
};

const BY_CODE: ReadonlyMap<string, string> = new Map(Object.entries(BACKUP_IMPORT_ERROR_TEXT));

/** Échec de l'import d'une sauvegarde, formulé pour un fichier quand il le concerne. */
export function backupImportErrorText(code: string): string {
  return BY_CODE.get(code) ?? responseErrorText(code);
}

/** Bilan d'un import ou d'une restauration : comptes ajoutés, puis doublons ignorés s'il y en a. */
export function backupSummaryText({ added, duplicates }: ImportSummary): string {
  const text = TEXT.import.added(added);
  return duplicates > 0 ? `${text} ${TEXT.import.duplicates(duplicates)}` : text;
}

/** Codes reformulés, pour les tests. */
export const REFORMULATED_BACKUP_ERRORS: readonly string[] = Object.keys(BACKUP_IMPORT_ERROR_TEXT);
