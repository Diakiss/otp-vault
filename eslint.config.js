/**
 * Règles de qualité et de sécurité (ADR-0001, ADR-0006).
 * Toute dérogation locale doit porter sa justification : `// eslint-disable-next-line règle -- raison`.
 */
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import noUnsanitized from 'eslint-plugin-no-unsanitized';
import tseslint from 'typescript-eslint';

const HTML_SINK = 'Écriture HTML par chaîne interdite (Trusted Types, ADR-0001) : utiliser textContent ou des composants.';
const PLAIN_STORAGE = 'Stockage en clair interdit : passer par chrome.storage, via la couche infrastructure.';

export default defineConfig([
  { ignores: ['dist/**', 'coverage/**', 'spikes/**', 'eslint.config.js'] },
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
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Aléa non cryptographique : utiliser crypto.getRandomValues().' },
        { property: 'innerHTML', message: HTML_SINK },
        { property: 'outerHTML', message: HTML_SINK },
        { property: 'insertAdjacentHTML', message: HTML_SINK },
        { object: 'document', property: 'write', message: HTML_SINK },
        { object: 'document', property: 'writeln', message: HTML_SINK },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'localStorage', message: PLAIN_STORAGE },
        { name: 'sessionStorage', message: PLAIN_STORAGE },
      ],
      'no-restricted-syntax': [
        'error',
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: HTML_SINK },
      ],
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        { allowExpressions: true, allowTypedFunctionExpressions: true },
      ],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    // Domaine pur (ADR-0001) : aucune API du navigateur ni d'extension, donc testable sous Node.
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'chrome', message: 'src/core ne dépend pas des API d\'extension : passer par un port.' },
        { name: 'window', message: 'src/core ne dépend pas du DOM.' },
        { name: 'document', message: 'src/core ne dépend pas du DOM.' },
        { name: 'localStorage', message: PLAIN_STORAGE },
        { name: 'sessionStorage', message: PLAIN_STORAGE },
      ],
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
