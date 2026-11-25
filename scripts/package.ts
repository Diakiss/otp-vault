/**
 * Paquet de la version (ADR-0013) : construit l'extension, archive dist/ de façon déterministe, puis écrit
 * l'archive et son empreinte SHA-256 dans release/. Deux exécutions sur le même code donnent la même empreinte.
 * Usage : npm run package
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createZip, type ZipEntry } from './lib/zip.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const RELEASE = path.join(ROOT, 'release');

async function readVersion(file: string): Promise<string> {
  const parsed: unknown = JSON.parse(await readFile(path.join(ROOT, file), 'utf8'));
  const version: unknown = typeof parsed === 'object' && parsed !== null ? Reflect.get(parsed, 'version') : undefined;
  if (typeof version !== 'string') {
    throw new Error(`${file} : version absente`);
  }
  return version;
}

async function distEntries(): Promise<ZipEntry[]> {
  const files = await readdir(DIST, { withFileTypes: true, recursive: true });
  return Promise.all(
    files
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const absolute = path.join(entry.parentPath, entry.name);
        return { path: path.relative(DIST, absolute).split(path.sep).join('/'), data: await readFile(absolute) };
      }),
  );
}

async function main(): Promise<number> {
  const version = await readVersion('package.json');
  const manifestVersion = await readVersion('src/manifest.json');
  if (version !== manifestVersion) {
    console.error(`Versions différentes : package.json ${version}, manifest ${manifestVersion}.`);
    return 1;
  }
  for (const script of ['scripts/build.ts', 'scripts/check-bundle.ts']) {
    const run = spawnSync(process.execPath, [path.join(ROOT, script)], { stdio: 'inherit' });
    if (run.status !== 0) {
      return run.status ?? 1;
    }
  }
  const archive = createZip(await distEntries());
  const name = `otp-vault-${version}.zip`;
  const digest = createHash('sha256').update(archive).digest('hex');
  await mkdir(RELEASE, { recursive: true });
  await writeFile(path.join(RELEASE, name), archive);
  await writeFile(path.join(RELEASE, 'SHA256SUMS'), `${digest}  ${name}\n`);
  console.log(`✓ release/${name} (${String(archive.length)} octets)\n  SHA-256 : ${digest}`);
  return 0;
}

process.exitCode = await main();
