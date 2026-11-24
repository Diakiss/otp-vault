import type { Prng } from './prng.ts';

/** Image en niveaux de gris (0 = noir, 255 = blanc), une valeur par pixel. */
export interface GrayBitmap {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8ClampedArray;
}

export interface ModuleRenderOptions {
  readonly moduleSize: number;
  readonly quietZone: number;
  readonly dark: number;
  readonly light: number;
}

export interface Placement {
  readonly centerX: number;
  readonly centerY: number;
  readonly scale: number;
  readonly rotationDeg: number;
}

export function createBitmap(width: number, height: number, fill: number): GrayBitmap {
  const pixels = new Uint8ClampedArray(width * height);
  pixels.fill(fill);
  return { width, height, pixels };
}

/** Rend une matrice QR avec sa zone de silence ; `isDark` décrit chaque module. */
export function renderModules(
  size: number,
  isDark: (row: number, col: number) => boolean,
  options: ModuleRenderOptions,
): GrayBitmap {
  const { moduleSize, quietZone, dark, light } = options;
  const side = (size + 2 * quietZone) * moduleSize;
  const bitmap = createBitmap(side, side, light);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (!isDark(row, col)) {
        continue;
      }
      const top = (row + quietZone) * moduleSize;
      const left = (col + quietZone) * moduleSize;
      for (let y = top; y < top + moduleSize; y++) {
        bitmap.pixels.fill(dark, y * side + left, y * side + left + moduleSize);
      }
    }
  }
  return bitmap;
}

function sampleBilinear(bitmap: GrayBitmap, x: number, y: number): number {
  const { width, height, pixels } = bitmap;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, width - 1);
  const y1 = Math.min(y0 + 1, height - 1);
  const fx = x - x0;
  const fy = y - y0;
  const topLeft = pixels[y0 * width + x0] ?? 0;
  const topRight = pixels[y0 * width + x1] ?? 0;
  const bottomLeft = pixels[y1 * width + x0] ?? 0;
  const bottomRight = pixels[y1 * width + x1] ?? 0;
  const top = topLeft + (topRight - topLeft) * fx;
  const bottom = bottomLeft + (bottomRight - bottomLeft) * fx;
  return top + (bottom - top) * fy;
}

/** Colle `layer` sur `base`, centré, mis à l'échelle et tourné (échantillonnage bilinéaire). */
export function composite(base: GrayBitmap, layer: GrayBitmap, placement: Placement): GrayBitmap {
  const pixels = base.pixels.slice();
  const theta = (placement.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const halfWidth = layer.width / 2;
  const halfHeight = layer.height / 2;
  const reach = Math.hypot(halfWidth, halfHeight) * placement.scale;
  const xStart = Math.max(0, Math.floor(placement.centerX - reach));
  const xEnd = Math.min(base.width - 1, Math.ceil(placement.centerX + reach));
  const yStart = Math.max(0, Math.floor(placement.centerY - reach));
  const yEnd = Math.min(base.height - 1, Math.ceil(placement.centerY + reach));

  for (let y = yStart; y <= yEnd; y++) {
    for (let x = xStart; x <= xEnd; x++) {
      const dx = x - placement.centerX;
      const dy = y - placement.centerY;
      const layerX = (dx * cos + dy * sin) / placement.scale + halfWidth;
      const layerY = (-dx * sin + dy * cos) / placement.scale + halfHeight;
      if (layerX < 0 || layerY < 0 || layerX > layer.width - 1 || layerY > layer.height - 1) {
        continue;
      }
      pixels[y * base.width + x] = sampleBilinear(layer, layerX, layerY);
    }
  }
  return { width: base.width, height: base.height, pixels };
}

function blurPass(source: GrayBitmap, radius: number, horizontal: boolean): GrayBitmap {
  const { width, height, pixels } = source;
  const output = new Uint8ClampedArray(pixels.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let offset = -radius; offset <= radius; offset++) {
        const sx = horizontal ? x + offset : x;
        const sy = horizontal ? y : y + offset;
        if (sx >= 0 && sy >= 0 && sx < width && sy < height) {
          sum += pixels[sy * width + sx] ?? 0;
          count++;
        }
      }
      output[y * width + x] = sum / count;
    }
  }
  return { width, height, pixels: output };
}

/** Flou de boîte séparable : approxime le flou optique d'une webcam. */
export function boxBlur(source: GrayBitmap, radius: number): GrayBitmap {
  return radius <= 0 ? source : blurPass(blurPass(source, radius, true), radius, false);
}

/** Bruit gaussien de capteur ; Uint8ClampedArray borne les valeurs à [0, 255]. */
export function addGaussianNoise(source: GrayBitmap, sigma: number, prng: Prng): GrayBitmap {
  if (sigma <= 0) {
    return source;
  }
  return { ...source, pixels: source.pixels.map((value) => value + prng.gaussian() * sigma) };
}
