/**
 * Contenu attendu de dist/ (ADR-0006, ADR-0013) : la construction le produit, le contrôle des fichiers livrés vérifie
 * qu'il n'y a ni fichier manquant ni fichier en trop, et le paquet de la version l'archive tel quel.
 */
import { ICON_SIZES } from './icon.ts';

/** Scripts produits (nom dans dist/, sans extension) → point d'entrée source. */
export const ENTRY_POINTS: Readonly<Record<string, string>> = {
  'service-worker': 'src/background/service-worker.ts',
  popup: 'src/ui/popup/main.tsx',
  onboarding: 'src/ui/onboarding/main.tsx',
  import: 'src/ui/import/main.tsx',
  options: 'src/ui/options/main.tsx',
  offscreen: 'src/offscreen/offscreen.ts',
};

/** Fichiers copiés tels quels : chemin dans dist/ → source. */
export const STATIC_FILES: Readonly<Record<string, string>> = {
  'manifest.json': 'src/manifest.json',
  'popup.html': 'src/ui/popup/popup.html',
  'popup.css': 'src/ui/popup/popup.css',
  'theme.css': 'src/ui/theme.css',
  'onboarding.html': 'src/ui/onboarding/onboarding.html',
  'import.html': 'src/ui/import/import.html',
  'import.css': 'src/ui/import/import.css',
  'options.html': 'src/ui/options/options.html',
  'offscreen.html': 'src/offscreen/offscreen.html',
  'page.css': 'src/ui/page.css',
};

/** Chemin d'une icône dans dist/, tel que le manifest le référence. */
export function iconPath(size: number): string {
  return `icons/${String(size)}.png`;
}

/** Tous les fichiers attendus dans dist/, triés, séparés par « / ». */
export function expectedDistFiles(wasmFile: string): readonly string[] {
  return [...Object.keys(ENTRY_POINTS).map((name) => `${name}.js`), ...Object.keys(STATIC_FILES), wasmFile, ...ICON_SIZES.map(iconPath)].sort();
}

export interface FileListDifference {
  readonly missing: readonly string[];
  readonly unexpected: readonly string[];
}

export function compareFileLists(actual: readonly string[], expected: readonly string[]): FileListDifference {
  const actualSet = new Set(actual);
  const expectedSet = new Set(expected);
  return {
    missing: expected.filter((file) => !actualSet.has(file)),
    unexpected: actual.filter((file) => !expectedSet.has(file)),
  };
}
