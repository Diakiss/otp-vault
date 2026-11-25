/**
 * Erreurs de l'import (ADR-0008), sur deux niveaux :
 * - `ImportError` : le lien entier est refusé, car mal formé, illisible ou d'un format inconnu ;
 * - `AccountRejection` : un compte d'un lien valide n'est pas importable, et l'aperçu dit pourquoi.
 * L'interface traduit chaque code en message.
 */
import type { Base64Error } from '../../shared/base64.ts';
import type { TotpParametersError } from '../otp/otp-parameters.ts';
import type { ProtobufError } from './protobuf-reader.ts';

export type ImportError =
  | ProtobufError
  | Base64Error
  | 'lien-trop-long'
  | 'lien-non-reconnu'
  | 'encodage-url-invalide'
  | 'parametre-en-double'
  | 'parametre-absent'
  | 'secret-illisible'
  | 'texte-illisible'
  | 'champ-mal-type'
  | 'version-non-prise-en-charge'
  | 'lot-invalide'
  | 'aucun-compte'
  | 'trop-de-comptes';

export type AccountRejection = TotpParametersError | 'hotp-non-pris-en-charge' | 'type-inconnu';
