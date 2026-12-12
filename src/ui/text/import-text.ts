/**
 * Messages de l'assistant d'import (ADR-0008, ADR-0012) : lien ou export refusé, compte non importable, caméra
 * indisponible. Chaque table couvre ses codes à la compilation ; un code inconnu donne un message générique.
 */
import type { BatchError } from '../../core/import/batch-assembler.ts';
import type { AccountRejection, ImportError } from '../../core/import/import-error.ts';
import type { CameraError } from '../import/camera-error.ts';
import { TEXT } from './fr.ts';

const UNREADABLE_EXPORT = 'Export illisible : structure inattendue.';

const READ_ERROR_TEXT: Readonly<Record<ImportError | BatchError, string>> = {
  'message-trop-long': 'Export trop volumineux.',
  'message-tronque': 'Export incomplet ou tronqué.',
  'entier-variable-invalide': UNREADABLE_EXPORT,
  'numero-de-champ-invalide': UNREADABLE_EXPORT,
  'type-de-champ-invalide': UNREADABLE_EXPORT,
  'base64-invalide': 'Export illisible : encodage invalide.',
  'lien-trop-long': 'Lien trop long.',
  'lien-non-reconnu': 'Ce n\'est ni un export de Google Authenticator ni un lien otpauth://.',
  'encodage-url-invalide': 'Lien mal encodé.',
  'parametre-en-double': 'Lien suspect : un paramètre y apparaît deux fois.',
  'parametre-absent': 'Lien incomplet : un paramètre manque.',
  'secret-illisible': 'Secret illisible.',
  'texte-illisible': 'Texte illisible : encodage UTF-8 invalide.',
  'champ-mal-type': 'Export illisible : champ inattendu.',
  'version-non-prise-en-charge':
    'Version d\'export non prise en charge : gardez vos comptes dans Google Authenticator, sans les supprimer.',
  'lot-invalide': 'Numérotation des QR codes de l\'export invalide.',
  'aucun-compte': 'Cet export ne contient aucun compte.',
  'trop-de-comptes': 'Cet export contient trop de comptes.',
  'lot-different': 'Ce QR code vient d\'un autre export : importez d\'abord l\'export en cours, ou recommencez.',
};

const REJECTION_TEXT: Readonly<Record<AccountRejection, string>> = {
  'secret-vide': 'Secret vide.',
  'secret-trop-long': 'Secret trop long.',
  'algorithme-non-pris-en-charge': 'Algorithme non pris en charge (MD5, par exemple).',
  'chiffres-non-pris-en-charge': 'Nombre de chiffres non pris en charge.',
  'periode-invalide': 'Période invalide.',
  'hotp-non-pris-en-charge': 'Compte à compteur (HOTP) : non pris en charge.',
  'type-inconnu': 'Type de compte inconnu.',
};

const CAMERA_ERROR_TEXT: Readonly<Record<CameraError, string>> = {
  'camera-refusee': 'Accès à la caméra refusé : autorisez-le, ou importez une image.',
  'camera-absente': 'Aucune caméra disponible : importez une image ou collez un lien.',
  'camera-indisponible': 'Caméra indisponible : elle est peut-être utilisée par une autre application.',
};

function lookup(table: Readonly<Record<string, string>>): (code: string) => string {
  const byCode: ReadonlyMap<string, string> = new Map(Object.entries(table));
  return (code) => byCode.get(code) ?? TEXT.errors.unknown;
}

/** Lien ou QR refusé, en entier. */
export const readErrorText = lookup(READ_ERROR_TEXT);
/** Compte d'un export valable, mais non importable. */
export const rejectionText = lookup(REJECTION_TEXT);
export const cameraErrorText = lookup(CAMERA_ERROR_TEXT);

/** Codes couverts, pour les tests. */
export const KNOWN_READ_ERRORS: readonly string[] = Object.keys(READ_ERROR_TEXT);
export const KNOWN_REJECTIONS: readonly string[] = Object.keys(REJECTION_TEXT);
export const KNOWN_CAMERA_ERRORS: readonly string[] = Object.keys(CAMERA_ERROR_TEXT);
