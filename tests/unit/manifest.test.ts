/**
 * Politique de sécurité du manifest (ADR-0001, ADR-0004).
 * Ces attentes traduisent les ADR : les faire évoluer exige d'abord une nouvelle ADR.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { extensionIdFromPublicKey } from '../../scripts/lib/extension-id.ts';

const EXPECTED_CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; "
  + "connect-src 'self'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'";

/**
 * Permissions validées par l'ADR-0001, puis par l'ADR-0013 (effacement du presse-papiers par un document hors
 * écran) ; le manifest ne déclare que celles dont le code a besoin.
 */
const ALLOWED_PERMISSIONS: ReadonlySet<string> = new Set(['storage', 'alarms', 'idle', 'offscreen', 'clipboardWrite']);

/** Clés qui élargiraient la surface d'attaque ou contourneraient l'ADR-0004 (mise à jour automatique). */
const FORBIDDEN_KEYS: readonly string[] = [
  'host_permissions',
  'optional_permissions',
  'optional_host_permissions',
  'content_scripts',
  'web_accessible_resources',
  'sandbox',
  'update_url',
  'oauth2',
];

type JsonObject = Readonly<Record<string, unknown>>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item: unknown) => typeof item === 'string');
}

async function loadManifest(): Promise<JsonObject> {
  const parsed: unknown = JSON.parse(await readFile(new URL('../../src/manifest.json', import.meta.url), 'utf8'));
  if (!isJsonObject(parsed)) {
    throw new TypeError('src/manifest.json : objet JSON attendu');
  }
  return parsed;
}

const manifest = await loadManifest();

describe('manifest.json : politique de sécurité', () => {
  it('est un manifest V3 dont le service worker est un module', () => {
    assert.equal(manifest['manifest_version'], 3);
    assert.deepEqual(manifest['background'], { service_worker: 'service-worker.js', type: 'module' });
  });

  it('ne demande que des permissions validées par les ADR-0001 et 0013', () => {
    const permissions = manifest['permissions'] ?? [];
    assert.ok(isStringArray(permissions), 'permissions doit être un tableau de chaînes');
    const unexpected = permissions.filter((permission) => !ALLOWED_PERMISSIONS.has(permission));
    assert.deepEqual(unexpected, []);
  });

  it('ne déclare aucune clé qui élargit la surface d\'attaque', () => {
    assert.deepEqual(FORBIDDEN_KEYS.filter((key) => key in manifest), []);
  });

  it('ferme la messagerie externe aux autres extensions et aux pages web', () => {
    assert.deepEqual(manifest['externally_connectable'], { ids: [] });
  });

  it('applique la CSP de l\'ADR-0001', () => {
    assert.deepEqual(manifest['content_security_policy'], { extension_pages: EXPECTED_CSP });
  });

  it('fixe l\'ID de l\'extension par une clé publique (ADR-0004)', () => {
    const key = manifest['key'];
    if (typeof key !== 'string') {
      assert.fail('Clé publique absente : lancer « npm run key:generate »');
    }
    assert.match(extensionIdFromPublicKey(key), /^[a-p]{32}$/);
  });

  it('ne reprend pas le nom d\'une marque tierce', () => {
    const name = manifest['name'];
    assert.ok(typeof name === 'string', 'name doit être une chaîne');
    assert.doesNotMatch(name, /google/i);
  });
});
