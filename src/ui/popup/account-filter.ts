/** Recherche dans la liste des comptes (ADR-0011), sans tenir compte de la casse ni des accents. */
import type { Labelled } from './code-display.ts';

/** Forme comparable d'un texte : minuscules, sans signes diacritiques (« Écureuil » et « ecureuil » se valent). */
export function searchKey(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr');
}

/** Comptes dont l'émetteur ou le nom contient chaque mot de la recherche, dans leur ordre d'origine. */
export function filterAccounts<T extends Labelled>(accounts: readonly T[], query: string): readonly T[] {
  const words = searchKey(query)
    .split(/\s+/u)
    .filter((word) => word !== '');
  if (words.length === 0) {
    return accounts;
  }
  return accounts.filter((entry) => {
    const haystack = searchKey(`${entry.issuer} ${entry.account}`);
    return words.every((word) => haystack.includes(word));
  });
}
