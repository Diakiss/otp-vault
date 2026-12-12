/**
 * Ce que les pages montrent de l'empreinte (ADR-0015), selon son état et la présence d'un lecteur : le bouton de la
 * popup, et la section des options.
 */
import type { FingerprintStatus, Reply } from '../../messaging/protocol.ts';
import type { ActiveFingerprint } from './webauthn-prf.ts';

/** Popup verrouillée : bouton de l'empreinte, phrase de passe redemandée, ou rien. */
export type FingerprintOffer =
  | { readonly kind: 'aucune' }
  | { readonly kind: 'phrase-requise' }
  | { readonly kind: 'empreinte'; readonly fingerprint: ActiveFingerprint };

/** Section des options : activation, état actif (désactivable même sans lecteur), absence de lecteur, ou erreur. */
export type FingerprintSectionState =
  | { readonly kind: 'indisponible' }
  | { readonly kind: 'inactive'; readonly userHandle: string }
  | { readonly kind: 'active'; readonly passphraseDue: boolean }
  | { readonly kind: 'erreur'; readonly code: string };

export function popupOffer(status: Reply<FingerprintStatus>, platformAvailable: boolean): FingerprintOffer {
  if (!status.ok || status.value.state !== 'active' || !platformAvailable) {
    return { kind: 'aucune' };
  }
  const { credentialId, prfSalt, passphraseDue } = status.value;
  return passphraseDue ? { kind: 'phrase-requise' } : { kind: 'empreinte', fingerprint: { credentialId, prfSalt } };
}

/** Après un échec : plus de bouton si l'empreinte n'est plus active, la phrase de passe si elle est redemandée. */
export function offerAfterFailure(offer: FingerprintOffer, error: string): FingerprintOffer {
  if (error === 'empreinte-inactive') {
    return { kind: 'aucune' };
  }
  return error === 'phrase-de-passe-requise' ? { kind: 'phrase-requise' } : offer;
}

export function sectionState(status: Reply<FingerprintStatus>, platformAvailable: boolean): FingerprintSectionState {
  if (!status.ok) {
    return { kind: 'erreur', code: status.error };
  }
  if (status.value.state === 'active') {
    return { kind: 'active', passphraseDue: status.value.passphraseDue };
  }
  return platformAvailable ? { kind: 'inactive', userHandle: status.value.userHandle } : { kind: 'indisponible' };
}
