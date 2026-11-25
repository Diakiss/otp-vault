/**
 * Règles de qualité et de sécurité (ADR-0001, ADR-0006, ADR-0007).
 * Toute dérogation locale doit porter sa justification : `// eslint-disable-next-line règle -- raison`.
 */
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import noUnsanitized from 'eslint-plugin-no-unsanitized';
import tseslint from 'typescript-eslint';

const HTML_SINK = 'Écriture HTML par chaîne interdite (Trusted Types, ADR-0001) : utiliser textContent ou des composants.';
const PLAIN_STORAGE = 'Stockage en clair interdit : passer par chrome.storage, via la couche infrastructure.';
const SYSTEM_CLOCK = 'Horloge système interdite dans le domaine (ADR-0007) : recevoir l\'instant en paramètre.';
const UI_BOUNDARY = 'Frontière de l\'interface (ADR-0001, ADR-0010) : seul le service worker manipule le stockage et les clés ; passer par le client de messagerie.';

// Un bloc qui redéfinit une règle remplace sa liste au lieu de la compléter : les blocs plus stricts
// reprennent donc ces listes communes avant d'y ajouter leurs propres interdictions.
const RESTRICTED_PROPERTIES = [
  { object: 'Math', property: 'random', message: 'Aléa non cryptographique : utiliser crypto.getRandomValues().' },
  { property: 'innerHTML', message: HTML_SINK },
  { property: 'outerHTML', message: HTML_SINK },
  { property: 'insertAdjacentHTML', message: HTML_SINK },
  { object: 'document', property: 'write', message: HTML_SINK },
  { object: 'document', property: 'writeln', message: HTML_SINK },
];
const RESTRICTED_GLOBALS = [
  { name: 'localStorage', message: PLAIN_STORAGE },
  { name: 'sessionStorage', message: PLAIN_STORAGE },
];
const RESTRICTED_SYNTAX = [
  { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: HTML_SINK },
];

export default defineConfig([
  // Les extensions de test (sonde, témoin) sont en JavaScript brut, chargées telles quelles par les tests de bout en
  // bout ; check:sources et gitleaks les analysent malgré tout.
  { ignores: ['dist/**', 'coverage/**', 'spikes/**', 'tests/e2e/fixtures/**', 'eslint.config.js'] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.json', './tsconfig.node.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { 'no-unsanitized': noUnsanitized },
    rules: {
      'no-unsanitized/method': 'error',
      'no-unsanitized/property': 'error',
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-console': 'error',
      eqeqeq: 'error',
      'max-lines': ['error', { max: 600, skipBlankLines: true, skipComments: true }],
      'no-restricted-properties': ['error', ...RESTRICTED_PROPERTIES],
      'no-restricted-globals': ['error', ...RESTRICTED_GLOBALS],
      'no-restricted-syntax': ['error', ...RESTRICTED_SYNTAX],
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        { allowExpressions: true, allowTypedFunctionExpressions: true },
      ],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    // Domaine pur (ADR-0001, ADR-0007) : ni API du navigateur ou d'extension, ni horloge système,
    // donc déterministe et testable sous Node.
    files: ['src/core/**/*.ts', 'src/shared/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...RESTRICTED_GLOBALS,
        { name: 'chrome', message: 'Le domaine ne dépend pas des API d\'extension : passer par un port.' },
        { name: 'window', message: 'Le domaine ne dépend pas du DOM.' },
        { name: 'document', message: 'Le domaine ne dépend pas du DOM.' },
      ],
      'no-restricted-properties': [
        'error',
        ...RESTRICTED_PROPERTIES,
        { object: 'Date', property: 'now', message: SYSTEM_CLOCK },
        { object: 'performance', property: 'now', message: SYSTEM_CLOCK },
      ],
      'no-restricted-syntax': [
        'error',
        ...RESTRICTED_SYNTAX,
        // `new Date(instant)` reste permis : seule la lecture de l'heure courante est interdite.
        { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: SYSTEM_CLOCK },
        { selector: "CallExpression[callee.name='Date']", message: SYSTEM_CLOCK },
      ],
    },
  },
  {
    // Interface (ADR-0001, ADR-0010) : les pages ne lisent ni le stockage ni les clés, elles écrivent au service worker.
    files: ['src/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-properties': ['error', ...RESTRICTED_PROPERTIES, { object: 'chrome', property: 'storage', message: UI_BOUNDARY }],
      'no-restricted-imports': ['error', { patterns: [{ group: ['**/core/vault/**', '**/core/crypto/**'], message: UI_BOUNDARY }] }],
    },
  },
  {
    files: ['scripts/**/*.ts', 'tests/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    // node:test : describe/it renvoient une promesse que le lanceur attend lui-même.
    files: ['tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: [{ from: 'package', package: 'node:test', name: ['describe', 'it', 'test', 'suite'] }] },
      ],
    },
  },
]);
