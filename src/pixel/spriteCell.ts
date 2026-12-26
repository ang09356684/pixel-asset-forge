import { cellFromRgba, type CellImage } from './fx/body';
import type { PixelAction } from './manifest';

/** A picture as bytes: RGBA, row by row. */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8Array;
}

/**
 * Where the pixels of a sprite sheet come from. The effects do not care: a browser hands over what a canvas gave it (preview/viewer.ts),
 * the tools read the files from disk (preview/disk.ts), a game gives what its engine has. null = not loaded yet.
 */
let source: (url: string) => Pixels | null = () => null;
export function setPixelSource(from: (url: string) => Pixels | null): void {
  source = from;
}
export const pixelsOf = (url: string): Pixels | null => source(url);

/** One cell of a sheet, 1 pixel = 1 cell of the drawing, mirrored when `flip`. null while the picture cannot be read: the caller does without. */
export function readSpriteCell(action: PixelAction, frame: number, flip: boolean): CellImage | null {
  const src = source(action.url);
  if (!src) return null;
  const [w, h] = action.cell;
  const [x0, y0] = [(frame % action.columns) * w, Math.floor(frame / action.columns) * h];
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) rgba.set(src.data.subarray(((y0 + y) * src.width + x0) * 4, ((y0 + y) * src.width + x0 + w) * 4), y * w * 4);
  return cellFromRgba(rgba, w, h, flip);
}
