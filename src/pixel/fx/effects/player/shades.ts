/**
 * After-images: a dash leaves the striker's own outline behind, twice. The one further back is half gone already, the nearer one is black
 * with a rim. They appear as he passes, never lie over him or ahead of him, and come apart before he walks back.
 */
import type { PixelTarget } from '../../buffer';
import type { CellImage } from '../../body';
import { at, fitRamp, L, type Ramp } from '../../color';
import { clamp01, seg } from '../../ease';
import { noise2 } from '../../rng';
import type { FxEffect, Point } from '../../types';

export interface Shade {
  /** the drawing it is an outline of, and where its top left cell is (layer px) */
  cell: CellImage;
  at: Point;
  /** ms since the attack began: he has passed, it begins to come apart, it is gone */
  from: number;
  fade: number;
  gone: number;
  /** the nearer one */
  young: boolean;
}

export interface ShadesParams {
  /** the older one first: the younger lies on top */
  shades: readonly Shade[];
  /** what he looks like himself at that time, and where; `middle` = the column between his feet */
  self: (tMs: number) => { cell: CellImage; at: Point; middle: number } | null;
  /** 1 = he strikes to the right */
  dir: 1 | -1;
  ramp: Ramp;
  seed?: number;
}

const has = (c: CellImage, x: number, y: number): boolean => x >= 0 && y >= 0 && x < c.width && y < c.height && c.data[y * c.width + x] !== 0;

export const shades: FxEffect<ShadesParams> = {
  name: 'shades',
  durationMs: (p) => Math.max(0, ...p.shades.map((s) => s.gone)),
  draw(target: PixelTarget, t: number, p: ShadesParams) {
    const ramp = fitRamp(p.ramp);
    const me = p.self(t);
    for (const { cell, at: o, from, fade, gone, young } of p.shades) {
      if (t < from || t >= gone) continue;
      const eaten = seg(t, fade, gone);
      for (let y = 0; y < cell.height; y++) {
        for (let x = 0; x < cell.width; x++) {
          if (!has(cell, x, y)) continue;
          const [lx, ly] = [o.x + x, o.y + y];
          if (!young && (lx + ly) & 1) continue;
          if (eaten > 0 && noise2(lx * 0.4, ly * 0.4, p.seed ?? 1) < clamp01(eaten) * 1.05) continue;
          // a blade the outline holds out in front would stick out beyond him like a third one of his own
          if (me && ((lx - me.middle) * p.dir > 0 || has(me.cell, lx - me.at.x, ly - me.at.y))) continue;
          const rim = !has(cell, x - 1, y) || !has(cell, x + 1, y) || !has(cell, x, y - 1) || !has(cell, x, y + 1);
          target.put(lx, ly, at(ramp, young ? (rim ? L.body : L.dark) : L.dim));
        }
      }
    }
  },
};
