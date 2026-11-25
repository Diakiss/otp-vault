/** Présentation d'un compte dans la popup (ADR-0011) : libellés, chiffres groupés et masquage. */
import { TEXT } from '../text/fr.ts';

export const MASK = '•';

export interface Labelled {
  readonly issuer: string;
  readonly account: string;
}

/** Chiffres groupés pour la lecture : « 123 456 » pour 6 chiffres, « 1234 5678 » pour 8. */
export function groupDigits(code: string): string {
  if (code.length < 6) {
    return code;
  }
  const middle = Math.ceil(code.length / 2);
  return `${code.slice(0, middle)} ${code.slice(middle)}`;
}

/** Code tel qu'affiché : masqué, il garde sa longueur et son groupement, sans aucun chiffre. */
export function displayedCode(code: string, masked: boolean): string {
  return groupDigits(masked ? MASK.repeat(code.length) : code);
}

/** Deux lignes de la liste : l'émetteur puis le compte, ou le compte seul s'il n'y a pas d'émetteur. */
export function accountLines({ issuer, account }: Labelled): readonly [string, string] {
  if (issuer !== '') {
    return [issuer, account];
  }
  return [account === '' ? TEXT.popup.unnamed : account, ''];
}

/** Nom d'un compte dans une phrase : « Émetteur (compte) », ou l'un des deux s'il manque l'autre. */
export function accountLabel(labelled: Labelled): string {
  const [primary, secondary] = accountLines(labelled);
  return secondary === '' ? primary : `${primary} (${secondary})`;
}
