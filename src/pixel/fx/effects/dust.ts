/**
 * Small dust puff at the feet (landing, dash start, knock-back). A cluster of small solid blobs,
 * light on top and a step darker underneath, that roll outward and up, then shrink away and step
 * darker one by one. Solid shapes only — no dithered checkerboard (that reads as noise, not dust).
 */
import type { PixelTarget } from '../buffer';
import { at, fitRamp, L, makeRamp, type Ramp } from '../color';
import { outCubic, seg } from '../ease';
import { disc } from '../raster';
import { randRange } from '../rng';
import type { FxEffect, Point } from '../types';

export const DUST_RAMP: Ramp = makeRamp(['#1d1a1f', '#3a3438', '#5d5455', '#857a74', '#ab9f94', '#cdc3b6', '#ece5da']);

export interface DustParams {
  /** foot point on the ground line */
  at: Point;
  /** drift: −1 left, 0 both ways, 1 right */
  dir?: -1 | 0 | 1;
  size?: number;
  ramp?: Ramp;
  seed?: number;
}

export const DUST_MS = 400;

export const dust: FxEffect<DustParams> = {
  name: 'dust',
  durationMs: () => DUST_MS,
  draw(target: PixelTarget, t: number, p: DustParams) {
    if (t < 0 || t >= DUST_MS) return;
    const ramp = fitRamp(p.ramp ?? DUST_RAMP);
    const k = p.size ?? 1;
    const seed = p.seed ?? 1;
    const dir = p.dir ?? 0;
    const n = 7;
    for (let i = 0; i < n; i++) {
      const delay = randRange(0, 40, seed, 91, i);
      const life = randRange(240, 360, seed, 92, i);
      const age = t - delay;
      if (age < 0 || age >= life) continue;
      const q = age / life;
      const side = dir !== 0 ? dir : i % 2 === 0 ? 1 : -1;
      const reach = randRange(0.25, 1, seed, 93, i);
      const move = outCubic(q);
      const dx = side * (1 + 13 * reach * k) * move;
      const dy = -(randRange(1, 6, seed, 94, i) * k) * move;
      const rMax = randRange(1.6, 3.2, seed, 96, i) * k * (1.1 - 0.5 * reach);
      const grow = outCubic(seg(q, 0, 0.35));
      const shrink = seg(q, 0.5, 1);
      const r = rMax * (0.45 + 0.55 * grow) * (1 - shrink);
      if (r < 0.6) continue;
      const cx = p.at.x + 0.5 + dx;
      const cy = p.at.y + 0.5 - r * 0.7 + dy;
      const old = shrink > 0.5;
      disc(target, cx, cy, r, (_d, _x, y) => {
        const top = y + 0.5 < cy - r * 0.2;
        return at(ramp, (top ? L.bright : L.body) - (old ? 1 : 0));
      });
    }
  },
};
