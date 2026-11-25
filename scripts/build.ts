/**
 * Construit l'extension dans dist/ avec esbuild (ADR-0006).
 * Usage : node scripts/build.ts [--watch]
 */
import { copyFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { context, type BuildOptions } from 'esbuild';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');

/** Scripts produits (nom dans dist/, sans extension) → point d'entrée source. */
const ENTRY_POINTS: Readonly<Record<string, string>> = {
  'service-worker': 'src/background/service-worker.ts',
  popup: 'src/ui/popup/main.tsx',
  onboarding: 'src/ui/onboarding/main.tsx',
  import: 'src/ui/import/main.tsx',
  options: 'src/ui/options/main.tsx',
};

/** Fichiers copiés tels quels : chemin dans dist/ → source. */
const STATIC_FILES: Readonly<Record<string, string>> = {
  'manifest.json': 'src/manifest.json',
  'popup.html': 'src/ui/popup/popup.html',
  'popup.css': 'src/ui/popup/popup.css',
  'theme.css': 'src/ui/theme.css',
  'onboarding.html': 'src/ui/onboarding/onboarding.html',
  'import.html': 'src/ui/import/import.html',
  'options.html': 'src/ui/options/options.html',
  'page.css': 'src/ui/page.css',
};

const BUILD_OPTIONS: BuildOptions = {
  entryPoints: Object.fromEntries(
    Object.entries(ENTRY_POINTS).map(([name, source]) => [name, path.join(ROOT, source)]),
  ),
  outdir: DIST,
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'chrome120',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  // Code livré non minifié : plus simple à auditer, sans coût réel pour une extension locale.
  minify: false,
  sourcemap: false,
  legalComments: 'eof',
  logLevel: 'warning',
};

async function copyStaticFiles(): Promise<void> {
  await Promise.all(
    Object.entries(STATIC_FILES).map(([target, source]) => copyFile(path.join(ROOT, source), path.join(DIST, target))),
  );
}

async function main(): Promise<void> {
  const watch = process.argv.includes('--watch');
  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
  await copyStaticFiles();
  const builder = await context(BUILD_OPTIONS);
  if (watch) {
    await builder.watch();
    console.log('Surveillance active. Les fichiers statiques ne sont copiés qu\'au démarrage.');
    return;
  }
  await builder.rebuild();
  await builder.dispose();
  console.log(`✓ Extension construite dans ${path.relative(ROOT, DIST)}/`);
}

await main();
