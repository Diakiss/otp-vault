/**
 * Caractères interdits dans les fichiers du dépôt (ADR-0008) : invisibles, de contrôle ou d'inversion du sens
 * d'écriture. Ils peuvent faire afficher un code différent de celui qui s'exécute (« Trojan Source »,
 * CVE-2021-42574), ou glisser dans une chaîne un caractère que personne ne voit à la relecture. Un test qui en a
 * besoin les écrit en séquence d'échappement, ou les construit avec `String.fromCodePoint`.
 */

export interface SourceFinding {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly codePoint: string;
}

/**
 * Contrôle (Cc), mise en forme (Cf), séparateurs de ligne, de paragraphe et d'espace (Zl, Zp, Zs), usage privé
 * (Co), demi-codets (Cs), non attribués (Cn), et « lettres » vides (remplissages hangeul, motif braille vide).
 */
const SUSPICIOUS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Zs}\p{Co}\p{Cs}\p{Cn}\u115F\u1160\u2800\u3164\uFFA0]/gu;
/** Seuls caractères de ces catégories admis : l'espace ordinaire, la tabulation et le retour chariot. */
const ALLOWED: ReadonlySet<string> = new Set([' ', '\t', '\r']);

export function findSuspiciousCharacters(file: string, text: string): SourceFinding[] {
  return text.split('\n').flatMap((line, index) =>
    Array.from(line.matchAll(SUSPICIOUS))
      .filter((match) => !ALLOWED.has(match[0]))
      .map((match) => ({ file, line: index + 1, column: match.index + 1, codePoint: formatCodePoint(match[0]) })),
  );
}

function formatCodePoint(char: string): string {
  return `U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`;
}
