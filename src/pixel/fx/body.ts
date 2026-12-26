/**
 * A sprite's drawing as a list of whole pixels an effect can take apart (defeat effects: disintegrate, burn).
 * The colours are the sprite's own; a pixel is either there and opaque, or not there.
 */
import { packRgb, type Packed } from './color';
import type { Point } from './types';

/** One drawing of a sprite atlas, as shown on screen (already mirrored if the sprite is): 0 = empty. */
export interface CellImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint32Array;
}

export interface BodyPixel {
  /** layer px */
  readonly x: number;
  readonly y: number;
  readonly c: Packed;
  /** on the silhouette's rim (an empty 4-neighbour) */
  readonly edge: boolean;
}

export interface SpriteBody {
  readonly pixels: readonly BodyPixel[];
  /** first and last row that has pixels (layer px, inclusive) */
  readonly top: number;
  readonly bottom: number;
}

/** RGBA bytes of one drawing (getImageData) → its pixels, mirrored when the sprite is drawn mirrored. */
export function cellFromRgba(rgba: ArrayLike<number>, width: number, height: number, flip: boolean): CellImage {
  const data = new Uint32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (rgba[i + 3] < 128) continue; // the atlases have binary alpha; the layer draws opaque pixels only
      data[y * width + (flip ? width - 1 - x : x)] = packRgb(rgba[i], rgba[i + 1], rgba[i + 2]);
    }
  }
  return { width, height, data };
}

/** The drawing placed with its top-left cell on layer pixel `at`; null when it has no pixels. */
export function spriteBody(cell: CellImage, at: Point): SpriteBody | null {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < cell.width && y < cell.height && cell.data[y * cell.width + x] !== 0;
  const pixels: BodyPixel[] = [];
  for (let y = 0; y < cell.height; y++) {
    for (let x = 0; x < cell.width; x++) {
      if (!on(x, y)) continue;
      const edge = !on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1);
      pixels.push({ x: at.x + x, y: at.y + y, c: cell.data[y * cell.width + x], edge });
    }
  }
  if (pixels.length === 0) return null;
  return { pixels, top: pixels[0].y, bottom: pixels[pixels.length - 1].y };
}
