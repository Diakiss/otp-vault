/**
 * Décodeurs QR interchangeables : BarcodeDetector natif (macOS) ou zxing-wasm embarqué.
 * Même contrat (`QrDecoder`) pour permettre la comparaison et le repli automatique.
 */
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import type { DecoderChoice, DecoderId } from '../shared/report-types.ts';

export interface QrDecoder {
  readonly id: DecoderId;
  decode(image: ImageData): Promise<string | null>;
}

interface DetectedBarcodeLike {
  readonly rawValue: string;
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<readonly DetectedBarcodeLike[]>;
}

interface BarcodeDetectorConstructorLike {
  new (options: { readonly formats: readonly string[] }): BarcodeDetectorLike;
  getSupportedFormats(): Promise<readonly string[]>;
}

const ZXING_WASM_PATH = 'wasm/zxing_reader.wasm';
let zxingConfigured = false;

function barcodeDetectorConstructor(): BarcodeDetectorConstructorLike | null {
  const candidate: unknown = Reflect.get(globalThis, 'BarcodeDetector');
  // API absente des typages DOM et de Windows/Linux : contrôle à l'exécution avant l'assertion.
  return typeof candidate === 'function' ? (candidate as BarcodeDetectorConstructorLike) : null;
}

export async function nativeSupport(): Promise<{ readonly available: boolean; readonly formats: readonly string[] }> {
  const constructor = barcodeDetectorConstructor();
  if (constructor === null) {
    return { available: false, formats: [] };
  }
  const formats = await constructor.getSupportedFormats();
  return { available: formats.includes('qr_code'), formats };
}

export async function createNativeDecoder(): Promise<QrDecoder | null> {
  const constructor = barcodeDetectorConstructor();
  if (constructor === null || !(await constructor.getSupportedFormats()).includes('qr_code')) {
    return null;
  }
  const detector = new constructor({ formats: ['qr_code'] });
  return {
    id: 'natif',
    decode: async (image) => (await detector.detect(image))[0]?.rawValue ?? null,
  };
}

export function createZxingDecoder(): QrDecoder {
  if (!zxingConfigured) {
    // Par défaut, zxing-wasm télécharge son .wasm depuis jsDelivr : interdit par MV3 et par la CSP.
    prepareZXingModule({
      overrides: {
        locateFile: (file: string, prefix: string) =>
          (file.endsWith('.wasm') ? chrome.runtime.getURL(ZXING_WASM_PATH) : `${prefix}${file}`),
      },
    });
    zxingConfigured = true;
  }
  return {
    id: 'zxing',
    decode: async (image) => {
      const [first] = await readBarcodes(image, {
        formats: ['QRCode'],
        tryHarder: true,
        tryRotate: true,
        tryInvert: false,
        tryDownscale: true,
        maxNumberOfSymbols: 1,
      });
      return first !== undefined && first.isValid ? first.text : null;
    },
  };
}

/** `auto` : natif s'il existe, sinon zxing-wasm. */
export async function resolveDecoder(choice: DecoderChoice): Promise<QrDecoder | null> {
  if (choice === 'zxing') {
    return createZxingDecoder();
  }
  const native = await createNativeDecoder();
  return choice === 'natif' ? native : native ?? createZxingDecoder();
}
