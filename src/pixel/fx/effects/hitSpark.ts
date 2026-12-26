/**
 * Hit spark for a struck character: a white star for one or two frames (the "hero" frame), then
 * tapered rays that stretch, thin and burn from the root, a small ring, and a few sparks thrown
 * along the blow.
 */
import type { PixelTarget } from '../buffer';
import { at, fitRamp, L, type Ramp } from '../color';
import { TAU, outCubic, seg, wrapAngle } from '../ease';
import { capsule, checker, diamond, dither, ellipsePixels } from '../raster';
import { randRange } from '../rng';
import type { FxEffect, Point } from '../types';

export interface HitSparkParams {
  at: Point;
  /** direction the blow travels (radians, screen) */
  angle: number;
  /** 1 = sized for an 80-pixel character */
  size?: number;
  ramp: Ramp;
  seed?: number;
}

export const HIT_SPARK_MS = 280;
/** white star: two frames at 60 fps */
const HERO_MS = 30;

export const hitSpark: FxEffect<HitSparkParams> = {
  name: 'hit-spark',
  durationMs: () => HIT_SPARK_MS,
  draw(target: PixelTarget, t: number, p: HitSparkParams) {
    if (t < 0 || t >= HIT_SPARK_MS) return;
    const ramp = fitRamp(p.ramp);
    const k = p.size ?? 1;
    const seed = p.seed ?? 1;
    const cx = p.at.x + 0.5;
    const cy = p.at.y + 0.5;
    const white = at(ramp, L.white);
    const hero = t < HERO_MS;

    // ring
    if (t >= 25 && t < 170) {
      const u = seg(t, 25, 170);
      const r = Math.round((3 + 7 * outCubic(u)) * k * 2) / 2;
      for (const px of ellipsePixels(r)) {
        const x = p.at.x + px.x;
        const y = p.at.y + px.y;
        if (u > 0.5 && !checker(x, y)) continue;
        // a gap on the side the blow came from
        const rel = Math.abs(wrapAngle(px.g - p.angle - Math.PI) - Math.PI);
        if (rel > Math.PI * 0.8) continue;
        target.put(x, y, at(ramp, u < 0.3 ? L.hot : u < 0.6 ? L.bright : L.body));
      }
    }

    // sparks
    for (let i = 0; i < 7; i++) {
      const life = randRange(140, 250, seed, 81, i);
      if (t >= life) continue;
      const a = p.angle + randRange(-0.9, 0.9, seed, 82, i);
      const v = randRange(0.09, 0.2, seed, 83, i) * k;
      const d = v * t * (1 - t / (2.4 * life));
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d + 0.0005 * t * t;
      const q = t / life;
      const hx = Math.floor(x);
      const hy = Math.floor(y);
      if (q > 0.7 && !dither(hx, hy, (1 - q) / 0.3)) continue;
      target.put(hx, hy, at(ramp, q < 0.4 ? L.white : L.hot));
      target.put(Math.floor(x - Math.cos(a)), Math.floor(y - Math.sin(a)), at(ramp, L.bright));
    }

    // rays: 0 hero white, 1 stretched + thinner, 2 only the main ray burning from the root
    const stage = hero ? 0 : t < 95 ? 1 : t < 150 ? 2 : 3;
    if (stage < 3) {
      const rays: [number, number, number][] = [
        [0, 11, 1.6],
        [Math.PI, 5, 1.2],
        [Math.PI / 2, 7, 1.3],
        [-Math.PI / 2, 7, 1.3],
        [TAU / 8, 4, 0.9],
      ];
      rays.forEach(([off, len0, w0], i) => {
        if (stage === 2 && i !== 0) return;
        const len = len0 * k * (stage === 0 ? 1 : stage === 1 ? 1.2 : 1.3);
        const w = w0 * k * (stage === 0 ? 1 : stage === 1 ? 0.65 : 0.55);
        const from = stage === 0 ? 0 : stage === 1 ? 0.15 : 0.4;
        const a = p.angle + off;
        capsule(
          target,
          cx + Math.cos(a) * len * from,
          cy + Math.sin(a) * len * from,
          cx + Math.cos(a) * len,
          cy + Math.sin(a) * len,
          (u) => w * Math.pow(1 - u, 1.5) + 0.45,
          (u) => {
            if (hero) return white;
            const drop = stage - 1;
            return at(ramp, (u < 0.3 ? L.white : u < 0.62 ? L.hot : L.bright) - drop);
          },
        );
      });
    }

    // core
    if (t < 110) diamond(target, p.at.x, p.at.y, Math.round((hero ? 3 : 2 - seg(t, HERO_MS, 110)) * k), (d) => (hero || d < 0.5 ? white : at(ramp, L.hot)));
  },
};
