import { FIXTURE_MANIFEST_FILE, type FixtureManifest } from '../shared/fixture-manifest.ts';
import type { UriScheme } from '../shared/report-types.ts';

const FIXTURE_DIR = 'fixtures';

function isFixtureManifest(value: unknown): value is FixtureManifest {
  return typeof value === 'object'
    && value !== null
    && Reflect.get(value, 'schemaVersion') === 1
    && Array.isArray(Reflect.get(value, 'fixtures'))
    && Array.isArray(Reflect.get(value, 'images'))
    && Array.isArray(Reflect.get(value, 'videos'));
}

export async function loadFixtureManifest(): Promise<FixtureManifest> {
  const response = await fetch(chrome.runtime.getURL(`${FIXTURE_DIR}/${FIXTURE_MANIFEST_FILE}`));
  if (!response.ok) {
    throw new Error(`Manifeste des fixtures introuvable (HTTP ${response.status})`);
  }
  const data: unknown = await response.json();
  if (!isFixtureManifest(data)) {
    throw new Error('Manifeste des fixtures invalide');
  }
  return data;
}

export function toImageData(source: CanvasImageSource, width: number, height: number): ImageData {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) {
    throw new Error('Contexte 2D indisponible');
  }
  context.drawImage(source, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

export async function loadFixtureImageData(file: string): Promise<ImageData> {
  const response = await fetch(chrome.runtime.getURL(`${FIXTURE_DIR}/${file}`));
  if (!response.ok) {
    throw new Error(`Image ${file} introuvable (HTTP ${response.status})`);
  }
  const bitmap = await createImageBitmap(await response.blob());
  try {
    return toImageData(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

/** Seul le schéma est exposé : le contenu d'un QR (potentiellement réel) n'est jamais affiché. */
export function classifyScheme(text: string): UriScheme {
  if (text.startsWith('otpauth-migration://')) {
    return 'otpauth-migration';
  }
  return text.startsWith('otpauth://') ? 'otpauth' : 'autre';
}
