/**
 * Réglages du lecteur de QR (ADR-0003) : QR seulement, recherche poussée, image tournée ou réduite si besoin, un seul
 * symbole par image. Séparés de l'adaptateur du navigateur pour être vérifiés sous Node sur des QR de test.
 */
import type { ReaderOptions } from 'zxing-wasm/reader';

export const QR_READER_OPTIONS: ReaderOptions = {
  formats: ['QRCode'],
  tryHarder: true,
  tryRotate: true,
  tryInvert: false,
  tryDownscale: true,
  maxNumberOfSymbols: 1,
};
