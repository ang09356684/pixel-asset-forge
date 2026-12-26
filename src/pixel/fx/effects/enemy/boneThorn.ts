/**
 * skeleton_knight, who hides behind his shield and stabs from the saddle, low and slanting down.
 *
 * - thornStab, the way of his short sword: one long thorn along the blade, 22 degrees below level, a bone-white core between dark red
 *   edges, with three barbs. No arc, and shorter than the lance-straight line of undead_knight. At the hit it runs off the blade into the
 *   target, so that the sword itself is seen.
 * - runThrough, the hit: a white needle, then a long black gash along the stab, and dark red thorns that burst out of its far end, on
 *   the way the blade was going: long in front, short behind.
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L } from '../../color';
import { TAU, clamp01, outBack, outCubic, seg } from '../../ease';
import { randRange } from '../../rng';
import type { FxEffect, Point } from '../../types';
import { SLASH_CONTACT_MS, SLASH_SWEEP_MS } from '../slash';
import { crumbling, inked, tongue } from './brush';
import type { CutParams } from './meleeCuts';
import type { BlowParams } from './meleeHits';
import { polygon, tooth } from './polygon';

/** The stab goes this far below level (radians): the line of the blade in the hit drawing. */
const DIP = (22 / 360) * TAU;
/** From the crossguard to past the point (sprite px, along the stab; 0 = the tip of the blade on the hit drawing). */
const THORN = { back: -18, past: 11, half: 3.2, belly: 0.3 } as const;
/** Barbs: where along the thorn (0–1), which edge (−1 upper, 1 lower), how long. They point back, like on a bramble. */
const BARBS = [
  [0.36, -1, 6.5],
  [0.5, 1, 5.5],
  [0.66, -1, 4],
] as const;
const GONE_MS = SLASH_CONTACT_MS + 45;

export const thornStab: FxEffect<CutParams> = {
  name: 'thorn-stab',
  durationMs: () => GONE_MS,
  draw(target: PixelTarget, t: number, p: CutParams) {
    if (t < 0 || t >= GONE_MS) return;
    const ramp = fitRamp(p.ramp);
    const f = p.hit.x < p.centre.x ? -1 : 1;
    const [ux, uy] = [f * Math.cos(DIP), Math.sin(DIP)];
    const long = THORN.past - THORN.back;
    // a stab: the whole thorn shoots forward; after the hit it runs out through its own point
    const push = (1 - outCubic(seg(t, 0, SLASH_SWEEP_MS))) * 24;
    const tail = outCubic(seg(t, SLASH_CONTACT_MS, GONE_MS)) * 0.95;
    // s along the thorn (0 … 1), o across it (< 0 = the upper edge)
    const spot = (s: number, o: number): Point => {
      const d = THORN.back + long * s - push;
      return { x: p.hit.x + 0.5 + ux * d - f * uy * o, y: p.hit.y + 0.5 + uy * d + Math.cos(DIP) * o };
    };
    const half = (s: number) => THORN.half * (s < THORN.belly ? 0.12 + (0.88 * s) / THORN.belly : (1 - s) / (1 - THORN.belly)) * (1 - 0.5 * tail);
    inked(target, at(ramp, L.shadow), (q) => {
      for (const [s, side, r] of BARBS) {
        if (s - 0.08 < tail) continue;
        const h = half(s) * side * 0.7;
        tooth(q, spot(s - 0.06, h), spot(s + 0.06, h), spot(s - 0.11, (half(s) + r * 0.7) * side), (u) => at(ramp, u > 0.75 ? L.hot : side < 0 ? L.body : L.dim));
      }
      const from = Math.max(0, tail);
      const n = 12;
      const edge = (side: number) => Array.from({ length: n + 1 }, (_, i) => from + ((1 - from) * i) / n).map((s) => spot(s, Math.max(0.6, half(s)) * side));
      polygon(q, [...edge(-1), ...edge(1).reverse()], (x, y) => {
        const [dx, dy] = [x + 0.5 - p.hit.x - 0.5, y + 0.5 - p.hit.y - 0.5];
        const s = clamp01((dx * ux + dy * uy + push - THORN.back) / long);
        const o = -f * dx * uy + dy * Math.cos(DIP);
        const k = o / Math.max(0.6, half(s));
        return at(ramp, s > 0.86 || (k > -0.55 && k < 0.3) ? (s > 0.35 ? L.white : L.hot) : k < 0 ? L.body : L.dim);
      });
    });
  },
};
const HERO_MS = 30;
const GASH_MS = 270;
/** The gash: half its length along the stab, half its height, and how far past the tip its middle is (sprite px): it begins where the blade ends. */
const GASH = { long: 8, half: 3, ahead: 6 } as const;
/**
 * The thorns: where on the gash (−1 behind … 1 the far end), degrees off the way of the stab (negative = up), length, bend. Well apart.
 * The stage ends 30 px behind the hit (bard), so the longest and their flight (6 px) are as long as they can be.
 */
const THORNS = [
  [-0.7, 128, 5, 1],
  [-0.35, -118, 4.5, -1],
  [-0.05, 74, 8, 2],
  [0.3, -58, 7, -2],
  [0.5, 50, 12, 3],
  [0.75, -30, 12, -2.5],
  [0.9, 25, 13, 2],
  [1, 0, 15, -1.5],
] as const;

export const runThrough: FxEffect<BlowParams> = {
  name: 'run-through',
  durationMs: () => GASH_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= GASH_MS) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const f = p.forward;
    const [ux, uy] = [f * Math.cos(DIP), Math.sin(DIP)];
    // from the middle of the pixel that is hit
    const c = { x: Math.floor(p.at.x) + 0.5 + ux * GASH.ahead, y: Math.floor(p.at.y) + 0.5 + uy * GASH.ahead };
    if (t < HERO_MS) {
      // a needle of light along the stab, thick in the body; it begins on the point of the blade and does not reach back over it
      for (const r of [-GASH.ahead, t < 16 ? 8 : 14]) tooth(target, { x: c.x + uy * 3, y: c.y - ux * 3 }, { x: c.x - uy * 3, y: c.y + ux * 3 }, { x: c.x + ux * r, y: c.y + uy * r }, () => at(ramp, L.white));
      return;
    }
    // they burst out of it, then come loose and fly on the same way, eaten away from the root
    const grow = outBack(seg(t, HERO_MS - 12, 72), 1.4);
    const fly = seg(t, 105, GASH_MS);
    const b = crumbling(target, seg(t, 165, GASH_MS), seed);
    THORNS.forEach(([on, deg, long, bend], i) => {
      const a = (deg / 360) * TAU + DIP;
      const [vx, vy] = [f * Math.cos(a), Math.sin(a)];
      const out = (on > 0 ? 6 : 3) * outCubic(fly);
      const root = { x: c.x + ux * on * GASH.long * 0.9 + vx * out, y: c.y + uy * on * GASH.long * 0.9 + vy * out };
      const r = (long + randRange(-1, 1, seed, 61, i)) * grow * (1 - 0.4 * fly);
      if (r < 1.5) return;
      // a rim of its own for each, so that they never run together
      inked(b, at(ramp, L.shadow), (q) =>
        tongue(q, root, { x: root.x + vx * r, y: root.y + vy * r }, bend * f, (long > 9 ? 1.7 : 1.4) * (1 - 0.35 * fly), (u) =>
          at(ramp, (u > 0.84 ? L.hot : u > 0.42 ? L.bright : u > 0.1 ? L.body : L.dim) - (fly > 0.5 ? 1 : 0))));
    });
    // the gash: nothing but black between torn red lips; it closes first
    const open = t < 60 ? 0.6 + 0.4 * seg(t, HERO_MS, 60) : 1 - seg(t, 100, 175);
    if (open < 0.1) return;
    const R = GASH.long + 2;
    for (let y = -R; y <= R; y++) {
      for (let x = -R; x <= R; x++) {
        const s = (x * ux + y * uy) / GASH.long;
        const o = Math.abs(-x * uy * f + y * Math.cos(DIP));
        const lip = GASH.half * open * (1 - s * s) + 0.9 * (Math.abs(((s * 4.5 + 9) % 1) - 0.5) - 0.25);
        if (Math.abs(s) < 1 && o < lip + 1) target.put(Math.floor(c.x) + x, Math.floor(c.y) + y, at(ramp, o < lip ? L.shadow : L.body));
      }
    }
  },
};
