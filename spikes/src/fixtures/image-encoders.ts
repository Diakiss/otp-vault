import { PNG } from 'pngjs';
import type { GrayBitmap } from './gray-bitmap.ts';

export function encodePng(bitmap: GrayBitmap): Buffer {
  const png = new PNG({ width: bitmap.width, height: bitmap.height });
  bitmap.pixels.forEach((value, index) => {
    const offset = index * 4;
    png.data[offset] = value;
    png.data[offset + 1] = value;
    png.data[offset + 2] = value;
    png.data[offset + 3] = 255;
  });
  return PNG.sync.write(png);
}

/**
 * Vidéo Y4M (YUV 4:2:0) en niveaux de gris : luminance = pixel, chrominance neutre.
 * Format lu par Chromium via --use-file-for-fake-video-capture (caméra simulée).
 */
export function encodeY4m(frames: readonly GrayBitmap[], fps: number): Buffer {
  const [first] = frames;
  if (first === undefined) {
    throw new Error('Au moins une image est requise');
  }
  const { width, height } = first;
  if (width % 2 !== 0 || height % 2 !== 0) {
    throw new Error('Le format 4:2:0 exige des dimensions paires');
  }
  const chroma = Buffer.alloc((width / 2) * (height / 2), 128);
  const parts: Buffer[] = [Buffer.from(`YUV4MPEG2 W${width} H${height} F${fps}:1 Ip A1:1 C420jpeg\n`, 'ascii')];
  for (const frame of frames) {
    if (frame.width !== width || frame.height !== height) {
      throw new Error('Toutes les images doivent avoir la même taille');
    }
    const luma = Buffer.from(frame.pixels.buffer, frame.pixels.byteOffset, frame.pixels.byteLength);
    parts.push(Buffer.from('FRAME\n', 'ascii'), luma, chroma, chroma);
  }
  return Buffer.concat(parts);
}
