/**
 * werewolf, unarmed and fast: one rake of the claws and a bite in the same leap. moonClaw is a single broad crescent moon, whole and
 * undivided (no three scratches), cold silver with a few craters and a dark red outer edge. wolfBite is a wolf's mouth, nothing
 * but the two rows of teeth in their red gums, four long canines among them: it snaps shut until the rows lock, then the teeth fly.
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L, RAMPS } from '../../color';
import { clamp01, inQuad, outCubic, seg, smoothstep, wrapAngle } from '../../ease';
import { arcBand } from '../../raster';
import { randRange } from '../../rng';
import type { FxEffect, Point } from '../../types';
import { SLASH_HOLD_MS, SLASH_SWEEP_MS } from '../slash';
import { burst, flat, inked } from './brush';
import { besideFace, type Aside, type CutParams } from './meleeCuts';
import type { BlowParams } from './meleeHits';
import { tooth } from './polygon';

const RED = RAMPS.blood;
const HELD = SLASH_SWEEP_MS + SLASH_HOLD_MS;
const MOON_MS = 270;
/** craters: where along the moon (0..1), how deep in it (0 = outer edge … 1), radius */
const CRATERS = [
  [0.36, 0.62, 1.7],
  [0.5, 0.45, 2.3],
  [0.62, 0.68, 1.5],
] as const;

/** The moon passes in front of the face, down to the teeth. */
const MOON: Aside = { ahead: 6, rise: -8, tall: 1 };

export const moonClaw: FxEffect<CutParams> = {
  name: 'moon-claw',
  durationMs: () => MOON_MS,
  draw(target: PixelTarget, t: number, swing: CutParams) {
    if (t < 0 || t >= MOON_MS) return;
    const p = besideFace(swing, MOON);
    const ramp = fitRamp(p.ramp);
    const span = p.dir > 0 ? wrapAngle(p.to - p.from) : -wrapAngle(p.from - p.to);
    const head = outCubic(seg(t, 0, SLASH_SWEEP_MS));
    const tail = smoothstep(seg(t, HELD - 50, MOON_MS - 10));
    if (head - tail < 0.03) return;
    const cool = t < 80 ? 0 : t < 170 ? 1 : 2;
    const wide = (p.width ?? 10) * 1.25;
    // thick in the middle, two sharp horns; the end that is going away is a horn too
    const thick = (u: number) => Math.max(1.05, wide * Math.sin(Math.PI * clamp01(u)) ** 1.25 * Math.min(1, 0.12 + (u - tail) * 5, head >= 1 ? 1 : 0.12 + (head - u) * 5));
    const long = Math.abs(span) * p.radius;
    inked(target, at(ramp, L.shadow), (b) => {
      arcBand(b, {
        cx: p.centre.x + 0.5,
        cy: p.centre.y + 0.5,
        sy: p.sy ?? 0.8,
        rot: p.rot ?? 0,
        radius: p.radius + 1.5,
        from: p.from + span * tail,
        span: span * (head - tail),
        width: (v) => thick(tail + v * (head - tail)),
        paint: (q, v) => {
          const u = tail + v * (head - tail);
          const w = thick(u);
          const deep = q * w; // px from the outer edge
          if (deep < 1.6 && w > 2.5) return at(RED, deep < 0.9 ? L.dim : L.body);
          if (CRATERS.some(([cu, cq, r]) => Math.hypot((u - cu) * long, (q - cq) * w) < r)) return at(ramp, L.body - Math.min(cool, 1));
          return at(ramp, (deep < 4 ? L.white : q < 0.72 ? L.hot : L.bright) - cool);
        },
      });
    });
  },
};

const BITE_MS = 380;
const SNAP_MS = 50;
const BREAK_MS = 135;
/** half the width of the mouth, and how far each gum stands from the line where the teeth meet */
const HALF = 17;
const bow = (x: number) => Math.max(0, 1 - Math.abs(x / HALF) ** 1.7);
const gum = (x: number) => 6.6 * bow(x);
/** teeth: where in the row, length, half their width. A wolf's: long canines above, the lower pair locks inside them */
const UPPER = [[-11.4, 4.5, 1.8], [-6.8, 15, 2.9], [0, 5, 2.4], [6.8, 15, 2.9], [11.4, 4.5, 1.8]] as const;
const LOWER = [[-10.4, 4, 1.7], [-3.4, 10, 2.3], [3.4, 10, 2.3], [10.4, 4, 1.7]] as const;

export const wolfBite: FxEffect<BlowParams> = {
  name: 'wolf-bite',
  durationMs: () => BITE_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= BITE_MS) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const k = p.size ?? 1;
    // the teeth meet a little below the point of contact, so the face stays free; the mouth leans the way he leaps
    const [cx, cy] = [p.at.x + 0.5, p.at.y + 0.5 + 5 * k];
    const lean = -p.forward * 0.16;
    const [ux, uy] = [Math.cos(lean), Math.sin(lean)];
    const place = (x: number, y: number): Point => ({ x: cx + k * (x * ux - y * uy), y: cy + k * (x * uy + y * ux) });
    const apart = 1 - inQuad(seg(t, 0, SNAP_MS));
    const shut = t >= SNAP_MS && t < SNAP_MS + 24;
    const cool = t < 105 ? 0 : 1;

    if (t < BREAK_MS) {
      // the corners of the mouth stay together: it opens like an almond, further down than up
      const edge = (x: number, side: 1 | -1) => side * (gum(x) + apart * (side < 0 ? 5 : 9) * bow(x));
      const put = shut ? flat(target, at(ramp, L.white)) : target;
      inked(target, at(ramp, L.shadow), (b) => {
        for (let x = -HALF; x <= HALF; x += 0.4) {
          for (let y = edge(x, -1); y <= edge(x, 1); y += 0.5) {
            const q = place(x, y);
            b.put(q.x, q.y, at(RED, L.dark)); // the throat, so that the teeth stand out on every player
          }
        }
      });
      const row = (teeth: typeof UPPER | typeof LOWER, side: 1 | -1) => {
        // the gum: a thin red bow over the roots, widest in the middle
        for (let x = -HALF; x <= HALF; x += 0.4) {
          for (let d = 0; d < 2.6; d += 0.5) {
            const q = place(x, edge(x, side) + side * (d - 0.4));
            put.put(q.x, q.y, at(RED, d < 1 ? L.dim : L.body));
          }
        }
        for (const [x, len, half] of teeth) {
          const root = edge(x, side);
          inked(target, at(RED, L.shadow), (b) => tooth(shut ? flat(b, at(ramp, L.white)) : b, place(x - half, root), place(x + half, root), place(x * 0.94, root - side * len), (u) => at(ramp, (u < 0.8 ? L.white : L.hot) - cool)));
        }
      };
      row(LOWER, 1);
      row(UPPER, -1);
    }
    // the claws strike first: a small white star where they land, between the open jaws
    if (t < 40) {
      const r = (t < 18 ? 8 : 6) * k;
      const spikes = [0.3, 1.7, 2.7, 3.9, 5.2].map((a, i) => ({ a, r: r * (i % 2 ? 0.75 : 1) }));
      inked(target, at(ramp, L.shadow), (b) => burst(b, p.at.x + 0.5, p.at.y + 0.5, spikes, 2 * k, () => at(ramp, L.white)));
    }
    if (t < BREAK_MS) return;
    // the teeth break out of the bite, each to its own side, and fall
    const ms = t - BREAK_MS;
    [...UPPER.map((f) => [...f, -1] as const), ...LOWER.map((f) => [...f, 1] as const)].forEach(([x, len, half, side], i) => {
      const life = BITE_MS - BREAK_MS - (i % 4) * 26;
      if (ms >= life) return;
      const from = place(x, side * (gum(x) - len / 2));
      const v = randRange(0.8, 1.25, seed, i, 41);
      const c = { x: from.x + ((x / HALF) * (x * p.forward > 0 ? 0.06 : 0.15) + randRange(-0.02, 0.02, seed, i, 44)) * v * ms, y: from.y + (side < 0 ? -0.085 : 0.015) * v * ms + 0.00075 * ms * ms };
      if (p.groundY !== undefined) c.y = Math.min(c.y, p.groundY - 2);
      const a = (side < 0 ? Math.PI / 2 : -Math.PI / 2) + (x / HALF) * randRange(0.004, 0.012, seed, i, 43) * ms;
      const [vx, vy] = [Math.cos(a), Math.sin(a)];
      const [l, h] = [len * 0.42 * k * (ms > life - 50 ? 0.6 : 1), half * k * 0.9];
      inked(target, at(ramp, L.shadow), (b) =>
        tooth(b, { x: c.x - vx * l - vy * h, y: c.y - vy * l + vx * h }, { x: c.x - vx * l + vy * h, y: c.y - vy * l - vx * h }, { x: c.x + vx * l, y: c.y + vy * l }, (u) => at(ramp, u < 0.3 ? L.bright : L.white)),
      );
    });
  },
};
