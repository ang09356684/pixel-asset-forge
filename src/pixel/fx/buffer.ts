import type { Packed } from './color';

/** Anything pixels can be painted into: the buffer itself, or a mask / recolour wrapper around it. */
export interface PixelTarget {
  put(x: number, y: number, c: Packed): void;
}

/** Only pixels for which keep(x, y) is true reach the target (dissolves, dither fades). */
export function masked(target: PixelTarget, keep: (x: number, y: number) => boolean): PixelTarget {
  return {
    put(x, y, c) {
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      if (keep(xi, yi)) target.put(xi, yi, c);
    },
  };
}

/** Every pixel is recoloured on the way through (hero white frames, ramp shifts). */
export function recoloured(target: PixelTarget, map: (c: Packed, x: number, y: number) => Packed): PixelTarget {
  return {
    put(x, y, c) {
      if (c) target.put(x, y, map(c, Math.floor(x), Math.floor(y)));
    },
  };
}

/** Records which pixels were painted (tests, hand-off checks); forwards to an optional target. */
export class PixelRecorder implements PixelTarget {
  readonly pixels = new Map<string, Packed>();
  constructor(private readonly next?: PixelTarget) {}
  put(x: number, y: number, c: Packed): void {
    if (!c) return;
    this.pixels.set(`${Math.floor(x)},${Math.floor(y)}`, c);
    this.next?.put(x, y, c);
  }
}

/**
 * A low-resolution RGBA frame: 1 buffer pixel = 1 sprite pixel. Everything an effect draws goes
 * through `put`, which floors to whole pixels and writes an opaque colour (or nothing). There is
 * no blending and no partial alpha, so a drawn pixel always has alpha 255.
 *
 * `bytes` can be handed straight to `new ImageData(bytes, width, height)`.
 */
export class PixelBuffer implements PixelTarget {
  readonly width: number;
  readonly height: number;
  readonly bytes: Uint8ClampedArray<ArrayBuffer>;
  readonly data: Uint32Array<ArrayBuffer>;

  constructor(width: number, height: number) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      throw new Error(`PixelBuffer needs positive integer size, got ${width}x${height}`);
    }
    this.width = width;
    this.height = height;
    const raw = new ArrayBuffer(width * height * 4);
    this.bytes = new Uint8ClampedArray(raw);
    this.data = new Uint32Array(raw);
  }

  clear(): void {
    this.data.fill(0);
  }

  /** Paint one pixel. Coordinates are floored (whole pixels only); colour 0 paints nothing. */
  put(x: number, y: number, c: Packed): void {
    if (!c) return;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi >= this.width || yi >= this.height) return;
    this.data[yi * this.width + xi] = c;
  }

  get(x: number, y: number): Packed {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi >= this.width || yi >= this.height) return 0;
    return this.data[yi * this.width + xi];
  }

  countDrawn(): number {
    let n = 0;
    for (let i = 0; i < this.data.length; i++) if (this.data[i]) n++;
    return n;
  }

  /** Bounding box of drawn pixels, or null when empty. */
  bounds(): { x0: number; y0: number; x1: number; y1: number } | null {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (!this.data[y * this.width + x]) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    return x0 === Infinity ? null : { x0, y0, x1, y1 };
  }

  copyFrom(other: PixelBuffer): void {
    if (other.width !== this.width || other.height !== this.height) throw new Error('PixelBuffer size mismatch');
    this.data.set(other.data);
  }
}
