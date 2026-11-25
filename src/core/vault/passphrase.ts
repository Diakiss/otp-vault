/**
 * Phrase de passe maître (plan initial, § 3 ; ADR-0002, ADR-0009) : 14 caractères au minimum, une phrase de cinq mots
 * étant recommandée. Forme NFC : une même phrase donne les mêmes octets, quels que soient le clavier et le système.
 */
import { err, ok, type Result } from '../../shared/result.ts';

export const MIN_PASSPHRASE_LENGTH = 14;
export const MAX_PASSPHRASE_LENGTH = 1024;
/** Un demi-codet isolé deviendrait U+FFFD en UTF-8 : deux phrases différentes donneraient les mêmes octets. */
const LONE_SURROGATE = /\p{Cs}/u;

export type PassphraseError = 'phrase-trop-courte' | 'phrase-trop-longue' | 'phrase-invalide';

/** Caractères d'un texte déjà en forme NFC : un émoji compte pour un, pas pour deux unités UTF-16. */
function characterCount(normalized: string): number {
  return Array.from(normalized).length;
}

/** Nombre de caractères de la phrase, une fois en forme NFC. */
export function passphraseLength(text: string): number {
  return characterCount(text.normalize('NFC'));
}

/**
 * Règles de la phrase de passe, sans l'encoder : la page de création du coffre s'en sert pour un retour immédiat
 * (ADR-0011), le service worker les réapplique. Renvoie la phrase en forme NFC.
 */
export function checkPassphrase(text: string): Result<string, PassphraseError> {
  if (LONE_SURROGATE.test(text)) {
    return err('phrase-invalide');
  }
  const normalized = text.normalize('NFC');
  const length = characterCount(normalized);
  if (length < MIN_PASSPHRASE_LENGTH) {
    return err('phrase-trop-courte');
  }
  if (length > MAX_PASSPHRASE_LENGTH) {
    return err('phrase-trop-longue');
  }
  return ok(normalized);
}

/** Octets UTF-8 de la phrase, à effacer après usage. Les espaces comptent : la phrase n'est jamais rognée. */
export function encodePassphrase(text: string): Result<Uint8Array<ArrayBuffer>, PassphraseError> {
  const checked = checkPassphrase(text);
  return checked.ok ? ok(new TextEncoder().encode(checked.value)) : checked;
}
