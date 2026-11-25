/**
 * Construit l'extension dans dist/ avec esbuild (ADR-0006).
 * Usage : node scripts/build.ts [--watch]
 */
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { context, type BuildOptions } from 'esbuild';
import { ZXING_WASM_SHA256, ZXING_WASM_VERSION } from 'zxing-wasm/reader';
import { ZXING_READER_WASM } from '../src/ui/import/zxing-asset.ts';
import { ENTRY_POINTS, iconPath, STATIC_FILES } from './lib/build-layout.ts';
import { ICON_SIZES, iconPng } from './lib/icon.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');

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

/**
 * Module WebAssembly du lecteur de QR (ADR-0003, ADR-0012) : servi par l'extension elle-même, jamais téléchargé.
 * Son chemin vient des exports du paquet, pas d'un chemin écrit en dur dans node_modules.
 */
const ZXING_READER_SOURCE = fileURLToPath(import.meta.resolve('zxing-wasm/reader/zxing_reader.wasm'));

async function copyStaticFiles(): Promise<void> {
  await Promise.all([
    ...Object.entries(STATIC_FILES).map(([target, source]) => copyFile(path.join(ROOT, source), path.join(DIST, target))),
    copyFile(ZXING_READER_SOURCE, path.join(DIST, ZXING_READER_WASM)),
  ]);
}

/** Le .wasm copié doit être exactement celui que le code JavaScript de zxing-wasm attend (empreinte publiée). */
async function checkZxingWasm(): Promise<void> {
  const digest = createHash('sha256')
    .update(await readFile(path.join(DIST, ZXING_READER_WASM)))
    .digest('hex');
  if (digest !== ZXING_WASM_SHA256) {
    throw new Error(`${ZXING_READER_WASM} ne correspond pas à zxing-wasm ${ZXING_WASM_VERSION} (empreinte ${digest})`);
  }
}

/** Icônes dessinées par du code (ADR-0013) : aucun fichier binaire dans le dépôt. */
async function writeIcons(): Promise<void> {
  await mkdir(path.join(DIST, 'icons'), { recursive: true });
  await Promise.all(ICON_SIZES.map((size) => writeFile(path.join(DIST, iconPath(size)), iconPng(size))));
}

async function main(): Promise<void> {
  const watch = process.argv.includes('--watch');
  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
  await copyStaticFiles();
  await checkZxingWasm();
  await writeIcons();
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
