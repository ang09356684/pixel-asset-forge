/**
 * Air wake behind a flying arrow, to replace the simple square trail later (not wired in).
 * The streaks stay where the air was cut: each is born at the arrow's tail at its birth time,
 * lies along the flight direction, stretches a little, steps darker and checkers out.
 * Pure function of time: the arrow's tail position is the straight line from → to over flightMs.
 */
import type { PixelTarget } from '../buffer';
import { at, fitRamp, L, type Ramp } from '../color';
import { clamp01 } from '../ease';
import { checker, line } from '../raster';
import { rand01, randRange } from '../rng';
import type { FxEffect, Point } from '../types';

export interface ArrowTrailParams {
  /** arrow tail at release and at arrival (layer sprite px) */
  from: Point;
  to: Point;
  flightMs: number;
  ramp: Ramp;
  seed?: number;
}

const BEAT_MS = 16;
const LIFE_MS = 150;

export const arrowTrail: FxEffect<ArrowTrailParams> = {
  name: 'arrow-trail',
  durationMs: (p) => Math.max(1, p.flightMs) + LIFE_MS,
  draw(target: PixelTarget, t: number, p: ArrowTrailParams) {
    const D = Math.max(1, p.flightMs);
    if (t < 0 || t >= D + LIFE_MS) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const dx = p.to.x - p.from.x;
    const dy = p.to.y - p.from.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const tail = (tt: number): Point => {
      const u = clamp01(tt / D);
      return { x: p.from.x + 0.5 + dx * u, y: p.from.y + 0.5 + dy * u };
    };
    const last = Math.floor(Math.min(t, D) / BEAT_MS);
    for (let i = Math.max(0, Math.floor((t - LIFE_MS) / BEAT_MS)); i <= last; i++) {
      const born = i * BEAT_MS;
      const age = t - born;
      if (age < 0 || age >= LIFE_MS) continue;
      const q = age / LIFE_MS;
      const b = tail(born);
      const side = i % 2 === 0 ? 1 : -1;
      // two lanes just above and below the shaft, spreading a little as the air settles
      const off = side * (2 + (rand01(seed, 101, i) < 0.3 ? 1 : 0) + Math.floor(q * 2));
      const L0 = randRange(4, 8, seed, 102, i) * (0.6 + q * 0.8);
      const x0 = b.x + nx * off;
      const y0 = b.y + ny * off;
      const lv = q < 0.35 ? L.bright : q < 0.7 ? L.body : L.dim;
      line(target, x0 - ux * L0, y0 - uy * L0, x0, y0, (u, x, y) => {
        // the far end and the old streaks checker out
        if ((u < 0.25 || q > 0.6) && !checker(x, y, i)) return 0;
        return at(ramp, u > 0.7 ? lv + 1 : lv);
      });
    }
  },
};
