/**
 * Construit les 4 extensions de test dans dist/ (esbuild), copie les fichiers statiques,
 * le .wasm de zxing et les fixtures, puis analyse les bundles (aperçu du contrôle CI prévu).
 */
import { copyFile, cp, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { build } from 'esbuild';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const FIXTURES = path.join(ROOT, 'out', 'fixtures');
const require = createRequire(import.meta.url);

interface ExtensionTarget {
  readonly name: string;
  readonly sourceDir: string;
  readonly entries: readonly string[];
  readonly statics: readonly string[];
}

const TARGETS: readonly ExtensionTarget[] = [
  { name: 'spike', sourceDir: 'src/extension', entries: ['sw.ts', 'diagnostics.ts', 'scan.ts'], statics: ['manifest.json', 'diagnostics.html', 'scan.html', 'styles.css'] },
  { name: 'control-open', sourceDir: 'src/control-open', entries: ['sw.ts'], statics: ['manifest.json'] },
  { name: 'control-silent', sourceDir: 'src/control-silent', entries: ['sw.ts'], statics: ['manifest.json'] },
  { name: 'probe', sourceDir: 'src/probe', entries: ['sw.ts'], statics: ['manifest.json'] },
];

/** Motifs que le futur contrôle CI devra refuser ou justifier dans le code livré. */
const BUNDLE_PATTERNS: readonly { readonly label: string; readonly pattern: RegExp }[] = [
  { label: 'eval(', pattern: /\beval\s*\(/g },
  { label: 'new Function', pattern: /new\s+Function\s*\(/g },
  { label: 'URL http(s) absolue', pattern: /https?:\/\/[^\s"'`)]+/g },
];

async function buildTarget(target: ExtensionTarget): Promise<string> {
  const outdir = path.join(DIST, target.name);
  await mkdir(outdir, { recursive: true });
  await build({
    entryPoints: target.entries.map((entry) => path.join(ROOT, target.sourceDir, entry)),
    outdir,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'chrome120',
    splitting: false,
    minify: false,
    legalComments: 'none',
    logLevel: 'warning',
  });
  await Promise.all(target.statics.map((file) => copyFile(path.join(ROOT, target.sourceDir, file), path.join(outdir, file))));
  return outdir;
}

async function addSpikeAssets(outdir: string): Promise<void> {
  const wasmSource = require.resolve('zxing-wasm/reader/zxing_reader.wasm');
  await mkdir(path.join(outdir, 'wasm'), { recursive: true });
  await copyFile(wasmSource, path.join(outdir, 'wasm', 'zxing_reader.wasm'));
  const files = await readdir(FIXTURES);
  const toCopy = files.filter((file) => file.endsWith('.png') || file === 'fixtures.json');
  await mkdir(path.join(outdir, 'fixtures'), { recursive: true });
  await Promise.all(toCopy.map((file) => cp(path.join(FIXTURES, file), path.join(outdir, 'fixtures', file))));
}

async function scanBundle(outdir: string): Promise<string[]> {
  const findings: string[] = [];
  for (const file of (await readdir(outdir)).filter((name) => name.endsWith('.js'))) {
    const source = await readFile(path.join(outdir, file), 'utf8');
    for (const { label, pattern } of BUNDLE_PATTERNS) {
      const matches = [...new Set(source.match(pattern) ?? [])];
      if (matches.length > 0) {
        findings.push(`${path.basename(outdir)}/${file} — ${label} : ${matches.slice(0, 4).join(' | ')}${matches.length > 4 ? ' …' : ''}`);
      }
    }
  }
  return findings;
}

async function main(): Promise<void> {
  await rm(DIST, { recursive: true, force: true });
  const findings: string[] = [];
  for (const target of TARGETS) {
    const outdir = await buildTarget(target);
    if (target.name === 'spike') {
      await addSpikeAssets(outdir);
    }
    findings.push(...await scanBundle(outdir));
    console.log(`✔ ${target.name} → ${path.relative(ROOT, outdir)}`);
  }
  console.log(findings.length === 0 ? 'Analyse des bundles : rien à signaler.' : `Analyse des bundles :\n  ${findings.join('\n  ')}`);
}

await main();
