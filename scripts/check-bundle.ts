/**
 * Contrôle des fichiers livrés dans dist/ (ADR-0006, ADR-0013) : échoue si un fichier manque ou est en trop, ou si
 * un script contient eval(), new Function() ou une URL distante qui n'est pas explicitement autorisée.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { ZXING_READER_WASM } from '../src/ui/import/zxing-asset.ts';
import { compareFileLists, expectedDistFiles } from './lib/build-layout.ts';
import { scanSource, type BundleFinding } from './lib/bundle-rules.ts';

const DIST = path.resolve(import.meta.dirname, '..', 'dist');

async function listScripts(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

async function scanFile(file: string): Promise<BundleFinding[]> {
  return scanSource(path.relative(DIST, file), await readFile(file, 'utf8'));
}

/** Fichiers de dist/, en chemins relatifs séparés par « / ». */
async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true, recursive: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
}

/** Aucun fichier ne doit manquer, aucun ne doit s'ajouter sans revue (ADR-0013). */
async function checkFileList(): Promise<boolean> {
  const { missing, unexpected } = compareFileLists(await listFiles(DIST), expectedDistFiles(ZXING_READER_WASM));
  for (const file of missing) {
    console.error(`✗ fichier manquant dans dist/ : ${file}`);
  }
  for (const file of unexpected) {
    console.error(`✗ fichier inattendu dans dist/ : ${file} (le déclarer dans scripts/lib/build-layout.ts après revue)`);
  }
  return missing.length === 0 && unexpected.length === 0;
}

async function main(): Promise<number> {
  if (!(await checkFileList())) {
    return 1;
  }
  const scripts = await listScripts(DIST);
  if (scripts.length === 0) {
    console.error('Aucun script dans dist/ : lancer « npm run build » d\'abord.');
    return 1;
  }
  const findings = (await Promise.all(scripts.map(scanFile))).flat();
  for (const finding of findings) {
    console.error(`✗ ${finding.file}:${finding.line} [${finding.ruleId}] ${finding.value}`);
  }
  if (findings.length > 0) {
    console.error(`${findings.length} motif(s) interdit(s) : corriger le code, ou documenter une exception dans scripts/lib/bundle-rules.ts.`);
    return 1;
  }
  console.log(`✓ ${scripts.length} script(s) analysé(s) dans dist/ : aucun motif interdit.`);
  return 0;
}

process.exitCode = await main();
