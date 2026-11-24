/**
 * Génère la paire RSA qui fixe l'ID de l'extension (ADR-0004) :
 * - clé publique (DER, base64) → champ `key` de src/manifest.json (non secrète, versionnée) ;
 * - clé privée (PEM) → ~/.config/otp-vault/extension-key.pem (droits 600), jamais dans le dépôt.
 * Ne remplace jamais une clé existante : changer de clé change l'ID, et le coffre deviendrait inaccessible.
 * Usage : node scripts/generate-key.ts  (dossier de la clé privée modifiable par OTP_VAULT_KEY_DIR)
 */
import { generateKeyPairSync } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { extensionIdFromPublicKey } from './lib/extension-id.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const MANIFEST_PATH = path.join(ROOT, 'src', 'manifest.json');
const KEY_DIR = process.env['OTP_VAULT_KEY_DIR'] ?? path.join(os.homedir(), '.config', 'otp-vault');
const PRIVATE_KEY_PATH = path.join(KEY_DIR, 'extension-key.pem');
const RSA_MODULUS_BITS = 2048;

type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAlreadyExistsError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'EEXIST';
}

/** Insère `key` juste après `version`, pour garder un manifest lisible. */
function withKey(manifest: JsonObject, key: string): JsonObject {
  const entries = Object.entries(manifest);
  const versionIndex = entries.findIndex(([name]) => name === 'version');
  entries.splice(versionIndex === -1 ? entries.length : versionIndex + 1, 0, ['key', key]);
  return Object.fromEntries(entries);
}

async function writePrivateKey(privateKey: string): Promise<void> {
  await mkdir(KEY_DIR, { recursive: true, mode: 0o700 });
  await chmod(KEY_DIR, 0o700);
  try {
    // Drapeau « wx » : échec si le fichier existe, plutôt que d'écraser une clé peut-être en service.
    await writeFile(PRIVATE_KEY_PATH, privateKey, { mode: 0o600, flag: 'wx' });
  } catch (error) {
    if (isAlreadyExistsError(error)) {
      throw new Error(`${PRIVATE_KEY_PATH} existe déjà alors que le manifest n'a pas de clé : `
        + 'restaurer la clé publique correspondante au lieu d\'en générer une nouvelle.', { cause: error });
    }
    throw error;
  }
}

async function main(): Promise<void> {
  const manifest: unknown = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
  if (!isJsonObject(manifest)) {
    throw new Error('src/manifest.json : objet JSON attendu');
  }
  const existingKey = manifest['key'];
  if (typeof existingKey === 'string') {
    console.log(`Clé déjà présente, rien à faire. ID de l'extension : ${extensionIdFromPublicKey(existingKey)}`);
    return;
  }
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: RSA_MODULUS_BITS,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  await writePrivateKey(privateKey);
  const key = publicKey.toString('base64');
  await writeFile(MANIFEST_PATH, `${JSON.stringify(withKey(manifest, key), null, 2)}\n`);
  console.log(`✓ Clé privée : ${PRIVATE_KEY_PATH} (droits 600, hors dépôt)`);
  console.log(`✓ Clé publique inscrite dans src/manifest.json. ID de l'extension : ${extensionIdFromPublicKey(key)}`);
}

await main();
