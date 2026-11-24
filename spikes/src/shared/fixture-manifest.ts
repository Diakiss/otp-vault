/**
 * Contrat entre le générateur de fixtures (Node) et les pages de test (extension).
 * Le texte encodé dans les QR n'y figure jamais : seule son empreinte SHA-256 est publiée.
 */

export type FixtureKind = 'otpauth-migration' | 'otpauth';
export type ImageVariant = 'net' | 'ecran-moyen' | 'ecran-difficile';
export type EccLevel = 'L' | 'M' | 'Q' | 'H';

export interface FixtureEntry {
  readonly id: string;
  readonly description: string;
  readonly kind: FixtureKind;
  readonly accountCount: number;
  /** Taille du protobuf MigrationPayload, 0 pour une URI otpauth simple. */
  readonly payloadBytes: number;
  readonly textLength: number;
  readonly textSha256: string;
  readonly qrVersion: number;
  /** Modules par côté, hors zone de silence. */
  readonly qrModules: number;
  readonly ecc: EccLevel;
}

export interface FixtureImage {
  /** Chemin relatif au dossier des fixtures. */
  readonly file: string;
  readonly fixtureId: string;
  readonly variant: ImageVariant;
  readonly width: number;
  readonly height: number;
  /** Résolution effective du QR dans l'image. */
  readonly pixelsPerModule: number;
  readonly rotationDeg: number;
  readonly noiseSigma: number;
  readonly blurRadius: number;
}

export interface FixtureVideo {
  readonly file: string;
  readonly fixtureId: string;
  readonly variant: ImageVariant;
  readonly width: number;
  readonly height: number;
  readonly frames: number;
}

export interface FixtureManifest {
  readonly schemaVersion: 1;
  readonly fixtures: readonly FixtureEntry[];
  readonly images: readonly FixtureImage[];
  readonly videos: readonly FixtureVideo[];
}

export const FIXTURE_MANIFEST_FILE = 'fixtures.json';
