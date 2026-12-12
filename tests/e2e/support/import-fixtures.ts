/**
 * Données de l'import de bout en bout (ADR-0012) : exports Google Authenticator et liens otpauth:// synthétiques,
 * puis leurs images et la vidéo de la caméra simulée, écrites dans un dossier temporaire. Aucun vrai secret.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ImportedAccountDto } from '../../../src/messaging/protocol.ts';
import { encodeMigrationPayload, toMigrationUri, toOtpauthUri, type FixtureAccount, type FixtureBatch } from '../../fixtures/migration-encoder.ts';
import { blankPng, qrMatrix, qrPixels, qrPng, y4mVideo } from '../../fixtures/qr-images.ts';

const WEBCRYPTO_NAMES = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512', MD5: 'MD5' } as const;
const PERIOD_SECONDS = 30;
const CAMERA_WIDTH = 1280;
const CAMERA_HEIGHT = 720;
const CAMERA_MODULE_PIXELS = 8;
const IMAGE_MODULE_PIXELS = 6;

/** Compte synthétique : secret de 20 octets dérivé de son numéro, jamais un vrai secret. */
function account(index: number, issuer: string, name: string, overrides: Partial<FixtureAccount> = {}): FixtureAccount {
  return {
    secret: Uint8Array.from({ length: 20 }, (_, position) => (index * 37 + position * 11) & 0xff),
    name,
    issuer,
    algorithm: 'SHA1',
    digits: 6,
    type: 'TOTP',
    counter: 0,
    ...overrides,
  };
}

/** Compte attendu dans la popup, pour le calcul TOTP de référence. */
export function reference(fixture: FixtureAccount): ImportedAccountDto {
  return {
    issuer: fixture.issuer,
    account: fixture.name,
    secret: Buffer.from(fixture.secret).toString('base64'),
    algorithm: WEBCRYPTO_NAMES[fixture.algorithm],
    digits: fixture.digits,
    periodSeconds: PERIOD_SECONDS,
  };
}

function batch(id: number, size: number, index: number, accounts: readonly FixtureAccount[], version?: number): string {
  const description: FixtureBatch = version === undefined ? { accounts, size, index, id } : { accounts, size, index, id, version };
  return toMigrationUri(encodeMigrationPayload(description));
}

/** Collage : un export d'un QR (un compte prêt, un HOTP, un MD5) et un lien otpauth://. */
export const PASTED = {
  ready: account(1, 'Exemple', 'alice@example.com'),
  hotp: account(2, 'Compteur', 'hotp@example.com', { type: 'HOTP', counter: 5 }),
  md5: account(3, 'Ancien', 'md5@example.com', { algorithm: 'MD5' }),
  otpauth: account(4, 'Banque', 'bob', { algorithm: 'SHA256', digits: 8 }),
} as const;
export const PASTED_EXPORT = batch(101, 1, 0, [PASTED.ready, PASTED.hotp, PASTED.md5]);
export const PASTED_OTPAUTH = toOtpauthUri(PASTED.otpauth, PERIOD_SECONDS);

/** Versions du format : la 2, des versions récentes de Google Authenticator, et une version inconnue. */
export const RECENT = account(10, 'Récent', 'henri@example.com');
export const RECENT_EXPORT = batch(505, 1, 0, [RECENT], 2);
export const UNKNOWN_VERSION_EXPORT = batch(606, 1, 0, [account(11, 'Futur', 'irene@example.com')], 3);

/** Images : un export en deux QR, un QR d'un autre export, une image sans QR. */
export const IMAGED = {
  first: account(5, 'Forge', 'carole'),
  second: account(6, 'Hébergeur', 'david', { algorithm: 'SHA512', digits: 8 }),
  other: account(7, 'Intrus', 'eve'),
} as const;

/** Caméra : un export d'un QR. */
export const FILMED = account(8, 'Messagerie pro', 'frank@example.com');

/** Compte lu pendant que le coffre se verrouille. */
export const LATE = account(9, 'Tardif', 'gaston');
export const LATE_OTPAUTH = toOtpauthUri(LATE, PERIOD_SECONDS);

export interface ImportFiles {
  readonly dir: string;
  readonly firstImage: string;
  readonly secondImage: string;
  readonly otherExportImage: string;
  readonly blankImage: string;
  readonly cameraVideo: string;
  remove(): Promise<void>;
}

/** Écrit les images et la vidéo dans un dossier temporaire, que seule `remove` supprime. */
export async function writeImportFiles(): Promise<ImportFiles> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'otp-vault-import-'));
  const file = (name: string): string => path.join(dir, name);
  const files = {
    firstImage: file('export-1-sur-2.png'),
    secondImage: file('export-2-sur-2.png'),
    otherExportImage: file('autre-export.png'),
    blankImage: file('sans-qr.png'),
    cameraVideo: file('camera.y4m'),
  };
  const cameraLink = batch(404, 1, 0, [FILMED]);
  const cameraMatrix = await qrMatrix(cameraLink);
  await Promise.all([
    writeFile(files.firstImage, await qrPng(batch(202, 2, 0, [IMAGED.first]), IMAGE_MODULE_PIXELS)),
    writeFile(files.secondImage, await qrPng(batch(202, 2, 1, [IMAGED.second]), IMAGE_MODULE_PIXELS)),
    writeFile(files.otherExportImage, await qrPng(batch(303, 1, 0, [IMAGED.other]), IMAGE_MODULE_PIXELS)),
    writeFile(files.blankImage, blankPng(320, 320)),
    writeFile(files.cameraVideo, y4mVideo(CAMERA_WIDTH, CAMERA_HEIGHT, qrPixels(cameraMatrix, CAMERA_WIDTH, CAMERA_HEIGHT, CAMERA_MODULE_PIXELS))),
  ]);
  return { dir, ...files, remove: () => rm(dir, { recursive: true, force: true }) };
}
