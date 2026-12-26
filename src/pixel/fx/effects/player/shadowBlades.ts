/**
 * assassin: two short blades of shadow. Everybody else's cut is brightest in the middle; these are black, with one bright edge.
 * shadowCut: a short one down from behind his head, then a long one up across it. They are bent towards each other and cross off the
 * middle, long behind and short in front: a straight, even X is the mark for a wrong answer in this game.
 * shadowPuff: where they cross the target goes up in black smoke. No star, no ring, no claw marks.
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L, type Ramp } from '../../color';
import { clamp01, lerp, outCubic, outQuad, seg, smoothstep } from '../../ease';
import { disc } from '../../raster';
import { randRange } from '../../rng';
import type { FxEffect, Point } from '../../types';
import type { CutParams } from '../enemy/meleeCuts';
import type { BlowParams } from '../enemy/meleeHits';
import { inked } from '../enemy/brush';
import { SLASH_HOLD_MS, SLASH_SWEEP_MS } from '../slash';

/** One stroke, seen by somebody who strikes to the right: from, to (cells from the hit, y down), how far it bulges to its right, how thick. */
interface Stroke {
  from: Point;
  to: Point;
  bend: number;
  wide: number;
  /** when its point sets out and arrives, and when its tail has caught up (ms) */
  out: readonly [number, number];
  gone: readonly [number, number];
}
const HELD = SLASH_SWEEP_MS + SLASH_HOLD_MS;
const CUT_MS = 270;
const SHORT: Stroke = { from: { x: -27, y: -24 }, to: { x: 15, y: 15 }, bend: -6, wide: 6, out: [0, 36], gone: [HELD - 10, CUT_MS - 40] };
const LONG: Stroke = { from: { x: -31, y: 20 }, to: { x: 19, y: -18 }, bend: 7, wide: 8, out: [22, SLASH_SWEEP_MS], gone: [HELD + 10, CUT_MS] };
/** the thickest part lies this far along */
const BELLY = 0.66;
/** the last cells before each end run to a point */
const TAPER = 9;
const KEY = 4096;

function blade(target: PixelTarget, ramp: Ramp, hit: Point, dir: 1 | -1, o: Stroke, t: number): void {
  const head = outCubic(seg(t, ...o.out));
  const tail = smoothstep(seg(t, ...o.gone));
  if (head <= 0 || head - tail < 0.02) return;
  const [vx, vy] = [o.to.x - o.from.x, o.to.y - o.from.y];
  const len = Math.hypot(vx, vy);
  const [ux, uy] = [vx / len, vy / len];
  const lit = Math.sign(o.bend); // the edge on the outside of the curve
  const cells = new Map<number, number>();
  const n = Math.ceil(len * 3);
  for (let i = Math.ceil(n * tail); i <= n * head; i++) {
    const v = i / n;
    const body = Math.sin((Math.PI / 2) * (v < BELLY ? v / BELLY : (1 - v) / (1 - BELLY))) ** 0.9;
    const half = (o.wide / 2) * body * Math.min(1, ((v - tail) * len) / TAPER, ((head - v) * len) / TAPER + (head < 1 ? 0 : 1)) * (1 - 0.4 * tail);
    const mid = o.bend * 4 * v * (1 - v);
    for (let q = -half; q <= half; q += 0.33) {
      const x = Math.floor(o.from.x + ux * v * len - uy * (mid + q) + 0.5);
      const y = Math.floor(o.from.y + uy * v * len + ux * (mid + q) + 0.5);
      const k = (y + KEY / 2) * KEY + x + KEY / 2;
      cells.set(k, Math.max(cells.get(k) ?? -1, (q * lit) / (half || 1)));
    }
  }
  inked(target, at(ramp, L.bright), (b) => {
    for (const [k, q] of cells) {
      const [x, y] = [(k % KEY) - KEY / 2, Math.floor(k / KEY) - KEY / 2];
      b.put(hit.x + dir * x, hit.y + y, at(ramp, q > 0.45 ? L.hot : q > 0 ? L.dark : L.shadow));
    }
  });
}

export const shadowCut: FxEffect<CutParams> = {
  name: 'shadow-cut',
  durationMs: () => CUT_MS,
  draw(target, t, p) {
    if (t < 0 || t >= CUT_MS) return;
    const ramp = fitRamp(p.ramp);
    for (const o of [SHORT, LONG]) blade(target, ramp, p.hit, p.dir, o, t);
  },
};

const PUFF_MS = 330;
const HERO_MS = 30;
/** the smoke: where each tongue of it stands (cells, forwards and down), how tall and how thick it gets, when it starts, which way it sways */
const TONGUES: readonly (readonly [x: number, y: number, tall: number, wide: number, late: number, sway: number])[] = [
  [-9, 5, 17, 5, 24, -1],
  [10, 6, 19, 5.5, 14, 1],
  [-3, 4, 27, 7, 6, 1],
  [5, 3, 31, 7.5, 0, -1],
];

export const shadowPuff: FxEffect<BlowParams> = {
  name: 'shadow-puff',
  durationMs: () => PUFF_MS,
  draw(target, t, p) {
    if (t < 0 || t >= PUFF_MS) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const f = p.forward;
    if (t < HERO_MS) {
      // the two edges meet: a white glint, longer along the long blade
      inked(target, at(ramp, L.bright), (b) => {
        for (const [ax, ay, long] of [[0.8, -0.6, 13], [0.72, 0.69, 8]] as const) {
          for (let d = -long; d <= long; d += 0.5) disc(b, p.at.x + 0.5 + f * ax * d, p.at.y + 0.5 + ay * d, 2.6 * (1 - Math.abs(d) / long) + 0.5, at(ramp, L.white));
        }
      });
      return;
    }
    // smoke: black tongues that shoot up, let go of the wound and thin out; one bright rim round all of them
    inked(target, at(ramp, t < 200 ? L.bright : L.body), (b) => {
      TONGUES.forEach(([x, y, tall, wide, late, sway], i) => {
        const age = t - HERO_MS - late;
        if (age <= 0) return;
        const u = clamp01(age / (PUFF_MS - HERO_MS - late));
        const top = tall * outQuad(clamp01(u * 2.6)) + 9 * u;
        const root = (tall + 6) * smoothstep(seg(u, 0.32, 1)); // the lower end follows
        const len = top - root;
        const fat = wide * randRange(0.9, 1.1, seed, i) * (1 - 0.75 * seg(u, 0.35, 1));
        for (let h = root; h <= top; h += 0.5) {
          const s = (h - root) / len; // 0 = lower end, 1 = tip
          const half = (fat / 2) * (1 - s) ** 0.75 * Math.min(1, 0.35 + s * 4);
          const mid = x + sway * (2.6 * Math.sin(h * 0.24 - t * 0.022) * Math.min(1, h / 8) + 0.1 * h);
          for (let q = -half; q <= half; q += 0.5) b.put(Math.floor(p.at.x + 0.5 + f * (mid + q)), Math.floor(p.at.y + 0.5 + y - h), at(ramp, L.shadow));
        }
      });
    });
    // chips of the edge, on along the way of the blades
    for (let i = 0; i < 5; i++) {
      const u = (t - HERO_MS) / randRange(120, 210, seed, i, 3);
      if (u >= 1) continue;
      const a = lerp(-0.95, 0.75, i / 4) + randRange(-0.1, 0.1, seed, i, 5);
      const d = 7 + 17 * outQuad(u);
      for (let k = 0; k < 3 - 2 * u; k++) target.put(Math.round(p.at.x + f * Math.cos(a) * (d + k)), Math.round(p.at.y + Math.sin(a) * (d + k)), at(ramp, u < 0.5 ? L.white : L.hot));
    }
  },
};
