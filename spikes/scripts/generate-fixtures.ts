/**
 * Génère des QR d'export Google Authenticator SYNTHÉTIQUES (secrets factices, PRNG déterministe) :
 * images PNG (net, écran filmé moyen, écran filmé difficile) et vidéos Y4M pour la caméra simulée.
 * Sortie : out/fixtures/ + fixtures.json (empreintes uniquement, jamais le texte encodé).
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { create, type QRCode } from 'qrcode';
import { singleAccount, syntheticAccounts } from '../src/fixtures/account-catalog.ts';
import {
  addGaussianNoise,
  boxBlur,
  composite,
  createBitmap,
  renderModules,
  type GrayBitmap,
} from '../src/fixtures/gray-bitmap.ts';
import { encodePng, encodeY4m } from '../src/fixtures/image-encoders.ts';
import { encodeMigrationPayload, toMigrationUri, toOtpauthUri } from '../src/fixtures/migration-encoder.ts';
import { createPrng, type Prng } from '../src/fixtures/prng.ts';
import { sha256Hex } from '../src/shared/digest.ts';
import {
  FIXTURE_MANIFEST_FILE,
  type EccLevel,
  type FixtureEntry,
  type FixtureImage,
  type FixtureKind,
  type FixtureManifest,
  type FixtureVideo,
  type ImageVariant,
} from '../src/shared/fixture-manifest.ts';

const OUT_DIR = path.resolve(import.meta.dirname, '..', 'out', 'fixtures');
const FRAME = { width: 1280, height: 720 } as const;
const SEED = 20_261_124;
const QUIET_ZONE = 4;
const CLEAN_MODULE_PX = 8;
const SCREEN_MODULE_PX = 6;
const VIDEO_FRAMES = 6;
const VIDEO_FPS = 15;
const TOTP_PERIOD_SECONDS = 30;

interface FixtureSpec {
  readonly id: string;
  readonly description: string;
  readonly kind: FixtureKind;
  readonly accountCount: number;
  readonly ecc: EccLevel;
  readonly videoVariants: readonly ImageVariant[];
}

/** Simulation d'un écran de téléphone filmé par une webcam 720p. */
interface ScreenProfile {
  readonly variant: Exclude<ImageVariant, 'net'>;
  readonly qrPixels: number;
  readonly rotationDeg: number;
  readonly dark: number;
  readonly light: number;
  readonly background: number;
  readonly blurRadius: number;
  readonly noiseSigma: number;
}

const SPECS: readonly FixtureSpec[] = [
  { id: 'ga-lot-5', description: 'Export synthétique, 5 comptes', kind: 'otpauth-migration', accountCount: 5, ecc: 'M', videoVariants: [] },
  { id: 'ga-lot-10', description: 'Export synthétique, 10 comptes', kind: 'otpauth-migration', accountCount: 10, ecc: 'M', videoVariants: ['ecran-moyen', 'ecran-difficile'] },
  { id: 'ga-lot-20', description: 'Export synthétique, 20 comptes (marge au-delà d\'un lot réel)', kind: 'otpauth-migration', accountCount: 20, ecc: 'M', videoVariants: ['ecran-moyen'] },
  { id: 'otpauth-unique', description: 'URI otpauth://totp classique, 1 compte', kind: 'otpauth', accountCount: 1, ecc: 'M', videoVariants: [] },
];

const SCREEN_PROFILES: readonly ScreenProfile[] = [
  { variant: 'ecran-moyen', qrPixels: 480, rotationDeg: 5, dark: 25, light: 235, background: 70, blurRadius: 1, noiseSigma: 8 },
  { variant: 'ecran-difficile', qrPixels: 360, rotationDeg: 12, dark: 45, light: 210, background: 90, blurRadius: 2, noiseSigma: 16 },
];

function buildText(spec: FixtureSpec, prng: Prng): { readonly text: string; readonly payloadBytes: number } {
  if (spec.kind === 'otpauth') {
    return { text: toOtpauthUri(singleAccount(prng), TOTP_PERIOD_SECONDS), payloadBytes: 0 };
  }
  const payload = encodeMigrationPayload({
    accounts: syntheticAccounts(spec.accountCount, prng),
    batchSize: 1,
    batchIndex: 0,
    batchId: -1_234_567_890 + spec.accountCount,
  });
  return { text: toMigrationUri(payload), payloadBytes: payload.length };
}

function isDarkModule(qr: QRCode): (row: number, col: number) => boolean {
  return (row, col) => qr.modules.get(row, col) === 1;
}

function renderScreen(qr: QRCode, profile: ScreenProfile, prng: Prng): GrayBitmap {
  const size = qr.modules.size;
  const layer = renderModules(size, isDarkModule(qr), {
    moduleSize: SCREEN_MODULE_PX,
    quietZone: QUIET_ZONE,
    dark: profile.dark,
    light: profile.light,
  });
  const placed = composite(createBitmap(FRAME.width, FRAME.height, profile.background), layer, {
    centerX: FRAME.width / 2,
    centerY: FRAME.height / 2,
    scale: profile.qrPixels / (size * SCREEN_MODULE_PX),
    rotationDeg: profile.rotationDeg,
  });
  return addGaussianNoise(boxBlur(placed, profile.blurRadius), profile.noiseSigma, prng);
}

function profileFor(variant: ImageVariant): ScreenProfile {
  const profile = SCREEN_PROFILES.find((candidate) => candidate.variant === variant);
  if (profile === undefined) {
    throw new Error(`Aucun profil d'écran pour la variante ${variant}`);
  }
  return profile;
}

async function writeArtifact(file: string, content: Buffer): Promise<void> {
  await writeFile(path.join(OUT_DIR, file), content);
}

async function main(): Promise<void> {
  await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(OUT_DIR, { recursive: true });
  const prng = createPrng(SEED);
  const fixtures: FixtureEntry[] = [];
  const images: FixtureImage[] = [];
  const videos: FixtureVideo[] = [];

  for (const spec of SPECS) {
    const { text, payloadBytes } = buildText(spec, prng);
    const qr = create(text, { errorCorrectionLevel: spec.ecc });
    const size = qr.modules.size;
    fixtures.push({
      id: spec.id,
      description: spec.description,
      kind: spec.kind,
      accountCount: spec.accountCount,
      payloadBytes,
      textLength: text.length,
      textSha256: await sha256Hex(text),
      qrVersion: qr.version,
      qrModules: size,
      ecc: spec.ecc,
    });

    const clean = renderModules(size, isDarkModule(qr), { moduleSize: CLEAN_MODULE_PX, quietZone: QUIET_ZONE, dark: 0, light: 255 });
    const cleanFile = `${spec.id}--net.png`;
    await writeArtifact(cleanFile, encodePng(clean));
    images.push({ file: cleanFile, fixtureId: spec.id, variant: 'net', width: clean.width, height: clean.height, pixelsPerModule: CLEAN_MODULE_PX, rotationDeg: 0, noiseSigma: 0, blurRadius: 0 });

    for (const profile of SCREEN_PROFILES) {
      const file = `${spec.id}--${profile.variant}.png`;
      await writeArtifact(file, encodePng(renderScreen(qr, profile, prng)));
      images.push({
        file,
        fixtureId: spec.id,
        variant: profile.variant,
        width: FRAME.width,
        height: FRAME.height,
        pixelsPerModule: Number((profile.qrPixels / size).toFixed(2)),
        rotationDeg: profile.rotationDeg,
        noiseSigma: profile.noiseSigma,
        blurRadius: profile.blurRadius,
      });
    }

    for (const variant of spec.videoVariants) {
      const profile = profileFor(variant);
      const frames = Array.from({ length: VIDEO_FRAMES }, () => renderScreen(qr, profile, prng));
      const file = `${spec.id}--${variant}.y4m`;
      await writeArtifact(file, encodeY4m(frames, VIDEO_FPS));
      videos.push({ file, fixtureId: spec.id, variant, width: FRAME.width, height: FRAME.height, frames: VIDEO_FRAMES });
    }
  }

  const manifest: FixtureManifest = { schemaVersion: 1, fixtures, images, videos };
  await writeArtifact(FIXTURE_MANIFEST_FILE, Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'));

  console.table(fixtures.map(({ id, accountCount, payloadBytes, textLength, qrVersion, qrModules, ecc }) => ({
    id, comptes: accountCount, protobuf_octets: payloadBytes, uri_caracteres: textLength, version_qr: qrVersion, modules: qrModules, ecc,
  })));
  console.log(`${images.length} images et ${videos.length} vidéos écrites dans ${path.relative(process.cwd(), OUT_DIR)}`);
}

await main();
