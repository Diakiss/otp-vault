/**
 * Retour immédiat sur une nouvelle phrase de passe et sa confirmation (ADR-0011), avec les règles mêmes du coffre.
 * Le service worker les réapplique : ce retour n'est qu'une aide à la saisie.
 */
import { checkPassphrase, MIN_PASSPHRASE_LENGTH, passphraseLength } from '../../messaging/page-rules.ts';
import { TEXT } from '../text/fr.ts';
import type { NoticeTone } from './notice-tone.ts';

export type PassphraseFeedback =
  | { readonly state: 'vide' }
  | { readonly state: 'trop-courte'; readonly missing: number }
  | { readonly state: 'trop-longue' }
  | { readonly state: 'invalide' }
  | { readonly state: 'a-confirmer' }
  | { readonly state: 'confirmation-differente' }
  | { readonly state: 'prete' };

export function passphraseFeedback(passphrase: string, confirmation: string): PassphraseFeedback {
  if (passphrase === '') {
    return { state: 'vide' };
  }
  const checked = checkPassphrase(passphrase);
  if (!checked.ok) {
    switch (checked.error) {
      case 'phrase-trop-courte':
        return { state: 'trop-courte', missing: MIN_PASSPHRASE_LENGTH - passphraseLength(passphrase) };
      case 'phrase-trop-longue':
        return { state: 'trop-longue' };
      case 'phrase-invalide':
        return { state: 'invalide' };
    }
  }
  if (confirmation === '') {
    return { state: 'a-confirmer' };
  }
  // Comparaison en forme NFC, celle que le coffre retient : une lettre accentuée saisie autrement reste identique.
  return checked.value === confirmation.normalize('NFC') ? { state: 'prete' } : { state: 'confirmation-differente' };
}

/** Message et ton du retour ; `undefined` tant qu'il n'y a rien à dire. */
export function feedbackNotice(feedback: PassphraseFeedback): { readonly tone: NoticeTone; readonly text: string } | undefined {
  switch (feedback.state) {
    case 'vide':
    case 'a-confirmer':
      return undefined;
    case 'trop-courte':
      return { tone: 'attention', text: TEXT.passphrase.missing(feedback.missing) };
    case 'trop-longue':
      return { tone: 'attention', text: TEXT.passphrase.tooLong };
    case 'invalide':
      return { tone: 'attention', text: TEXT.passphrase.invalid };
    case 'confirmation-differente':
      return { tone: 'attention', text: TEXT.passphrase.mismatch };
    case 'prete':
      return { tone: 'succes', text: TEXT.passphrase.ready };
  }
}
