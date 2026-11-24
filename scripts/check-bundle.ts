/**
 * Contrôle des fichiers livrés dans dist/ (ADR-0006) : échoue si un script contient eval(),
 * new Function() ou une URL distante qui n'est pas explicitement autorisée.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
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

async function main(): Promise<number> {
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
