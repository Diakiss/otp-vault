/**
 * Messages des erreurs renvoyées par le service worker (ADR-0011). La table couvre chaque code à la compilation : un
 * code ajouté au protocole sans message ne compile pas. Un code inconnu, qui ne peut venir que d'une réponse
 * inattendue, donne un message générique. Les refus propres à l'empreinte, que seuls ses messages produisent, ont
 * leur table à côté de ceux de WebAuthn (fingerprint-text.ts, ADR-0015).
 */
import {
  MAX_ACCOUNTS,
  MAX_INACTIVITY_MINUTES,
  MAX_PASSPHRASE_LENGTH,
  MIN_INACTIVITY_MINUTES,
  MIN_PASSPHRASE_LENGTH,
} from '../../messaging/page-rules.ts';
import type { FingerprintError, ResponseError } from '../../messaging/protocol.ts';
import { TEXT } from './fr.ts';

const RESPONSE_ERROR_TEXT: Readonly<Record<Exclude<ResponseError, FingerprintError>, string>> = {
  'expediteur-refuse': 'Demande refusée : elle ne vient pas de l\'extension.',
  'page-non-autorisee': 'Cette page n\'a pas le droit de faire cette action.',
  'message-invalide': 'Demande mal formée.',
  'coffre-illisible': 'Le coffre enregistré est illisible.',
  'version-non-prise-en-charge': 'Ce coffre vient d\'une version plus récente de l\'extension.',
  'parametres-de-derivation-refuses': 'Les paramètres de chiffrement du coffre sont refusés.',
  'phrase-trop-courte': `La phrase de passe doit compter au moins ${MIN_PASSPHRASE_LENGTH} caractères.`,
  'phrase-trop-longue': `La phrase de passe ne doit pas dépasser ${MAX_PASSPHRASE_LENGTH} caractères.`,
  'phrase-invalide': 'La phrase de passe contient un caractère invalide.',
  'coffre-absent': 'Aucun coffre : créez-le d\'abord.',
  'coffre-existant': 'Un coffre existe déjà dans ce navigateur.',
  'coffre-verrouille': 'Le coffre est verrouillé.',
  'coffre-corrompu': 'Le coffre est endommagé : il ne peut pas être ouvert.',
  'phrase-incorrecte': 'Phrase de passe incorrecte.',
  'trop-de-tentatives': 'Trop de tentatives : patientez avant de réessayer.',
  'compte-introuvable': 'Ce compte n\'existe plus.',
  'trop-de-comptes': `Le coffre ne peut pas dépasser ${MAX_ACCOUNTS} comptes.`,
  'delai-invalide': `Le délai doit être un nombre entier de ${MIN_INACTIVITY_MINUTES} à ${MAX_INACTIVITY_MINUTES} minutes.`,
  'erreur-interne': 'Erreur interne de l\'extension.',
  'service-injoignable': 'L\'extension ne répond pas. Fermez puis rouvrez la page.',
  'reponse-invalide': 'Réponse inattendue de l\'extension.',
};

const BY_CODE: ReadonlyMap<string, string> = new Map(Object.entries(RESPONSE_ERROR_TEXT));

/** Message d'une erreur reçue du service worker. */
export function responseErrorText(code: string): string {
  return BY_CODE.get(code) ?? TEXT.errors.unknown;
}

/** Codes couverts par la table, pour les tests. */
export const KNOWN_RESPONSE_ERRORS: readonly string[] = Object.keys(RESPONSE_ERROR_TEXT);
