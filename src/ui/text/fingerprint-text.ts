/**
 * Messages des échecs de l'empreinte (ADR-0015) : refus du service worker que seuls les messages de l'empreinte
 * produisent, et échecs de WebAuthn, qui restent dans la page. La table couvre chacun de ces codes à la compilation ;
 * tout autre code garde son message habituel.
 */
import { FINGERPRINT_PASSPHRASE_DAYS } from '../../messaging/page-rules.ts';
import type { FingerprintError } from '../../messaging/protocol.ts';
import type { WebAuthnError } from '../components/webauthn-prf.ts';
import { responseErrorText } from './error-text.ts';

const FINGERPRINT_ERROR_TEXT: Readonly<Record<FingerprintError | WebAuthnError, string>> = {
  'empreinte-inactive':
    'L\'empreinte n\'est plus active pour ce coffre : déverrouillez-le avec la phrase de passe, puis réactivez l\'empreinte dans les options.',
  'empreinte-refusee': 'Cette empreinte n\'ouvre pas le coffre : utilisez la phrase de passe.',
  'phrase-de-passe-requise': `Tapez votre phrase de passe : elle est redemandée au moins tous les ${FINGERPRINT_PASSPHRASE_DAYS} jours, pour que vous ne l'oubliiez pas.`,
  'empreinte-annulee': 'Lecture de l\'empreinte annulée.',
  'empreinte-non-prise-en-charge': 'Ce navigateur ou cet appareil ne permet pas de déverrouiller le coffre par empreinte.',
  'empreinte-indisponible': 'Le lecteur d\'empreinte ne répond pas. Réessayez, ou utilisez la phrase de passe.',
};

const BY_CODE: ReadonlyMap<string, string> = new Map(Object.entries(FINGERPRINT_ERROR_TEXT));

/** Message d'un échec reçu pendant une action de l'empreinte, qu'il vienne de WebAuthn ou du service worker. */
export function fingerprintErrorText(code: string): string {
  return BY_CODE.get(code) ?? responseErrorText(code);
}

/** Codes couverts par la table, pour les tests. */
export const KNOWN_FINGERPRINT_ERRORS: readonly string[] = Object.keys(FINGERPRINT_ERROR_TEXT);
