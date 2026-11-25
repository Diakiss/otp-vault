/**
 * Contrôle des fichiers texte du dépôt (ADR-0008) : échoue si l'un d'eux contient un caractère invisible, de
 * contrôle ou d'inversion du sens d'écriture. La documentation est contrôlée aussi : elle fait partie de la revue.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { findSuspiciousCharacters, type SourceFinding } from './lib/source-hygiene.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const IGNORED_DIRECTORIES: ReadonlySet<string> = new Set(['.git', 'node_modules', 'dist', 'out', 'coverage']);
const TEXT_FILE = /\.(?:ts|tsx|js|mjs|cjs|json|html|css|md|yml|yaml|toml)$|^\.(?:npmrc|editorconfig|gitignore)$|^pre-commit$/;

async function listTextFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry): Promise<string[]> => {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        return IGNORED_DIRECTORIES.has(entry.name) ? [] : listTextFiles(fullPath);
      }
      return entry.isFile() && TEXT_FILE.test(entry.name) ? [fullPath] : [];
    }),
  );
  return nested.flat();
}

async function scanFile(file: string): Promise<SourceFinding[]> {
  return findSuspiciousCharacters(path.relative(ROOT, file), await readFile(file, 'utf8'));
}

async function main(): Promise<number> {
  const files = await listTextFiles(ROOT);
  const findings = (await Promise.all(files.map(scanFile))).flat();
  for (const finding of findings) {
    console.error(`✗ ${finding.file}:${finding.line}:${finding.column} ${finding.codePoint}`);
  }
  if (findings.length > 0) {
    console.error(`${findings.length} caractère(s) invisible(s) ou de contrôle : les écrire en séquence d'échappement.`);
    return 1;
  }
  console.log(`✓ ${files.length} fichier(s) analysé(s) : aucun caractère invisible ni de contrôle.`);
  return 0;
}

process.exitCode = await main();
