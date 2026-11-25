/**
 * Libellés affichables (ADR-0008). L'affichage reste en texte brut (Preact, Trusted Types) : ce nettoyage vise
 * l'usurpation visuelle et la mise en page, pas l'injection de code.
 */

export const MAX_LABEL_LENGTH = 100;
const ELLIPSIS = '…';
/** Tabulations et sauts de ligne séparent des mots : ils deviennent des espaces au lieu de disparaître. */
const LINE_BREAKS = /[\t\n\v\f\r\u0085\u2028\u2029]/g;
/**
 * Caractères supprimés : contrôle (Cc) ; mise en forme invisible (Cf : largeur nulle, inversion du sens
 * d'écriture, BOM…) ; demi-codets isolés (Cs) ; usage privé (Co) ; non attribués (Cn) ; « lettres » vides,
 * souvent utilisées pour simuler un nom vierge (remplissages hangeul, motif braille vide).
 */
const NEUTRALIZED = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\u115F\u1160\u2800\u3164\uFFA0]/gu;
const WHITESPACE_RUN = /\s+/gu;
const ISSUER_SEPARATOR = ':';

export interface AccountLabels {
  readonly issuer: string;
  readonly account: string;
}

/**
 * Libellé sûr à afficher : caractères neutralisés, espaces regroupés, forme NFC, au plus `MAX_LABEL_LENGTH`
 * caractères. La normalisation vient après la suppression, qui peut rapprocher une lettre de son accent.
 */
export function sanitizeLabel(text: string): string {
  const cleaned = text
    .replace(LINE_BREAKS, ' ')
    .replace(NEUTRALIZED, '')
    .replace(WHITESPACE_RUN, ' ')
    .normalize('NFC')
    .trim();
  const codePoints = Array.from(cleaned);
  if (codePoints.length <= MAX_LABEL_LENGTH) {
    return cleaned;
  }
  return codePoints.slice(0, MAX_LABEL_LENGTH - 1).join('').trimEnd() + ELLIPSIS;
}

/**
 * Émetteur et compte affichables. Google Authenticator conserve souvent un nom de la forme « Émetteur:compte » :
 * l'émetteur en est déduit s'il manque, et le préfixe est retiré du compte s'il répète l'émetteur.
 */
export function accountLabels(name: string, issuer: string): AccountLabels {
  const cleanName = sanitizeLabel(name);
  const cleanIssuer = sanitizeLabel(issuer);
  const separator = cleanName.indexOf(ISSUER_SEPARATOR);
  if (separator < 0) {
    return { issuer: cleanIssuer, account: cleanName };
  }
  const prefix = cleanName.slice(0, separator).trim();
  const account = cleanName.slice(separator + 1).trim();
  if (cleanIssuer === '') {
    return { issuer: prefix, account };
  }
  return { issuer: cleanIssuer, account: prefix === cleanIssuer ? account : cleanName };
}
