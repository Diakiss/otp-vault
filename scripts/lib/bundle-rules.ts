/**
 * Règles du contrôle des fichiers livrés (ADR-0006) : aucune évaluation dynamique de code,
 * aucune URL distante. Une exception est toujours une valeur EXACTE, accompagnée de sa justification.
 */

export interface BundleRule {
  readonly id: string;
  readonly description: string;
  /** Doit porter le drapeau `g` (parcours de toutes les occurrences). */
  readonly pattern: RegExp;
}

export interface AllowedMatch {
  readonly ruleId: string;
  readonly value: string;
  readonly reason: string;
}

export interface BundleFinding {
  readonly file: string;
  readonly line: number;
  readonly ruleId: string;
  readonly value: string;
}

export const BUNDLE_RULES: readonly BundleRule[] = [
  { id: 'eval', description: 'évaluation de code par eval()', pattern: /\beval\s*\(/g },
  { id: 'new-function', description: 'construction de code par new Function()', pattern: /\bnew\s+Function\s*\(/g },
  { id: 'url-distante', description: 'URL absolue http(s)', pattern: /\bhttps?:\/\/[^\s"'`<>()\\]+/g },
];

const XML_NAMESPACE_REASON = 'Identifiant d\'espace de noms XML passé à createElementNS par Preact : aucune requête réseau.';

/** Exceptions documentées : chacune est une valeur exacte, version comprise quand l'URL en porte une. */
export const ALLOWED_MATCHES: readonly AllowedMatch[] = [
  {
    ruleId: 'url-distante',
    value: 'https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.6/dist/${}/${}',
    reason:
      'Chemin de chargement par défaut du .wasm de zxing-wasm, jamais utilisé : la page d\'import charge le fichier de l\'extension (locateFile), et la CSP bloquerait la requête (ADR-0003, ADR-0012).',
  },
  {
    ruleId: 'url-distante',
    value: 'https://www.npmjs.com/package/hash-wasm',
    reason: 'Lien de l\'en-tête de licence de hash-wasm, reporté en fin de fichier par esbuild : aucune requête réseau (ADR-0009).',
  },
  { ruleId: 'url-distante', value: 'http://www.w3.org/2000/svg', reason: XML_NAMESPACE_REASON },
  { ruleId: 'url-distante', value: 'http://www.w3.org/1998/Math/MathML', reason: XML_NAMESPACE_REASON },
  { ruleId: 'url-distante', value: 'http://www.w3.org/1999/xhtml', reason: XML_NAMESPACE_REASON },
];

/**
 * Dans un gabarit, chaque `${…}` devient `${}` : esbuild renomme les variables d'une construction à l'autre, et
 * seules les parties fixes identifient une URL. Un hôte dynamique, comme `https://${hôte}/`, reste signalé.
 */
const TEMPLATE_INTERPOLATION = /\$\{[^}]*\}/g;

export function normalizeMatch(value: string): string {
  return value.replace(TEMPLATE_INTERPOLATION, '${}');
}

function lineAt(source: string, index: number): number {
  let line = 1;
  for (let newline = source.indexOf('\n'); newline !== -1 && newline < index; newline = source.indexOf('\n', newline + 1)) {
    line++;
  }
  return line;
}

export function scanSource(
  file: string,
  source: string,
  rules: readonly BundleRule[] = BUNDLE_RULES,
  allowed: readonly AllowedMatch[] = ALLOWED_MATCHES,
): BundleFinding[] {
  const findings: BundleFinding[] = [];
  for (const rule of rules) {
    if (!rule.pattern.global) {
      throw new TypeError(`Règle « ${rule.id} » : le motif doit porter le drapeau g`);
    }
    for (const match of source.matchAll(rule.pattern)) {
      const value = normalizeMatch(match[0]);
      const isAllowed = allowed.some((entry) => entry.ruleId === rule.id && entry.value === value);
      if (!isAllowed) {
        findings.push({ file, line: lineAt(source, match.index), ruleId: rule.id, value });
      }
    }
  }
  return findings;
}
