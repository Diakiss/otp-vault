/**
 * Lecture des QR dans la page d'import (ADR-0003, ADR-0012). Le module WebAssembly de zxing-wasm est servi par
 * l'extension : par défaut, la bibliothèque le téléchargerait depuis jsDelivr, ce que la CSP interdit de toute façon.
 * Aucune image n'est conservée : chacune est lue puis oubliée.
 */
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { QR_READER_OPTIONS } from './qr-options.ts';
import { ZXING_READER_WASM } from './zxing-asset.ts';

let prepared = false;

function prepare(): void {
  if (prepared) {
    return;
  }
  prepareZXingModule({
    overrides: {
      locateFile: (file: string, prefix: string) => (file.endsWith('.wasm') ? chrome.runtime.getURL(ZXING_READER_WASM) : `${prefix}${file}`),
    },
  });
  prepared = true;
}

/** Texte du QR lisible dans l'image, ou `undefined`. */
export async function decodeQr(image: ImageData): Promise<string | undefined> {
  prepare();
  const [first] = await readBarcodes(image, QR_READER_OPTIONS);
  return first?.isValid === true ? first.text : undefined;
}

/**
 * Image choisie par l'utilisateur : décodée par le navigateur, puis lue. Chrome et Brave décodent PNG, JPEG et WebP,
 * mais pas le HEIC des photos d'iPhone (ADR-0012).
 */
export async function decodeImageFile(file: Blob): Promise<string | undefined> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (context === null) {
      return undefined;
    }
    context.drawImage(bitmap, 0, 0);
    return await decodeQr(context.getImageData(0, 0, bitmap.width, bitmap.height));
  } finally {
    bitmap.close();
  }
}

/** Image courante de la vidéo de la caméra, lue puis oubliée ; `undefined` tant que la vidéo n'a pas d'image. */
export async function decodeVideoFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): Promise<string | undefined> {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth === 0) {
    return undefined;
  }
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) {
    return undefined;
  }
  context.drawImage(video, 0, 0);
  return decodeQr(context.getImageData(0, 0, canvas.width, canvas.height));
}
