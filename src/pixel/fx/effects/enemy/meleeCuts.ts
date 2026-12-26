/**
 * The weapon trails of the melee enemies, one each, in place of the shared crescent (slash.ts). They take the same swing
 * (centre, radius, angles) and keep its clock: the blade is through at SLASH_CONTACT_MS, when the heart is lost.
 *
 *  - scimitarCut (goblin): a short, fat, chipped hack; bits break off it. Brass, as in the old art.
 *  - rustyCut (skeleton_soldier_2): the notched blade leaves three broken scratches, and flakes of rust drop out of them.
 *  - ridingCut (undead_knight): no arc. One long straight line through the target, as from a horse going past.
 *  - cleave (death_knight): a wide, dark violet sheet with a burning rim, hanging in front of the face down to the chest.
 *  - maul (ogre): no edge at all. The way of an iron ball, as wide as the ball, grooved by its spikes, with the ball left standing in it.
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L, RAMPS } from '../../color';
import { TAU, clamp01, lerp, outCubic, seg, smoothstep, wrapAngle } from '../../ease';
import { arcBand, checker, dither, line } from '../../raster';
import { noise2, rand01, randRange } from '../../rng';
import type { FxEffect, Point, Struck } from '../../types';
import { slashPoint, SLASH_HOLD_MS, SLASH_MS, SLASH_SWEEP_MS, type SlashParams } from '../slash';
import { burst, crumbling, inked, tongue } from './brush';

export interface Drawn {
  frame: number;
  behind: number;
}
export interface CutParams extends SlashParams {
  /** the blade tip on the hit drawing (layer px) */
  hit: Point;
  /** where the weapon is in the drawings before the hit, in order (layer px; only with `cutLeadMs`, playerAttackFx.ts) */
  before?: Point[];
  /** for a cut that is drawn on the weapon, from before the hit on: which drawing of the attack is on the screen now, and how many cells he still is
   *  behind the place he strikes from. `tMs` is on the clock of the cut. Without it: by the clock, and he stands there already */
  drawn?: (tMs: number) => Drawn;
  /** the same two as the blow gets, for a cut that already shows a part of it (only with `onBody`, playerAttackFx.ts) */
  groundY?: number;
  body?: () => Struck;
  /** half the width of whoever is hit (cells of the layer), for a cut that has to be longer than that */
  wide?: number;
}

/** Where a trail passes the target: its foremost point lies `ahead` px in front of the hit (the blow joins the two) and `rise` px above it; `tall`: height to width. */
export interface Aside {
  ahead: number;
  rise: number;
  tall: number;
}

/** The swing of the blade, moved out of a face that leans forward: as wide as before, it starts where the blade does and ends as low as `end` (screen y; without it: as the blade). */
export function besideFace(p: CutParams, { ahead, rise, tall }: Aside, end?: number): CutParams {
  const side = p.hit.x < p.centre.x ? -1 : 1;
  const centre = { x: p.hit.x - side * (ahead + p.radius), y: p.hit.y - rise };
  const start = slashPoint(p, p.from, p.radius);
  const foot = Math.asin(Math.max(-1, Math.min(1, ((end ?? slashPoint(p, p.to, p.radius).y) - centre.y) / (p.radius * tall))));
  return { ...p, centre, from: Math.atan2((start.y - centre.y) / tall, start.x - centre.x), to: side < 0 ? Math.PI - foot : foot, sy: tall, rot: 0 };
}

const spanOf = (p: SlashParams): number => (p.dir > 0 ? wrapAngle(p.to - p.from) : -wrapAngle(p.from - p.to));
const HELD = SLASH_SWEEP_MS + SLASH_HOLD_MS;

/** Direction of travel at fraction v of the swing (radians, screen). */
function headingAt(p: SlashParams, v: number): number {
  const a = p.from + spanOf(p) * v;
  const [q0, q1] = [slashPoint(p, a, p.radius), slashPoint(p, a + 0.02 * p.dir, p.radius)];
  return Math.atan2(q1.y - q0.y, q1.x - q0.x);
}

const bandOf = (p: SlashParams) => ({ cx: p.centre.x + 0.5, cy: p.centre.y + 0.5, sy: p.sy ?? 0.8, rot: p.rot ?? 0 });

/** The hack passes in front of the face, far enough forward that the sword under it stays seen. */
const SCIMITAR: Aside = { ahead: 16, rise: -10, tall: 1 };

export const scimitarCut: FxEffect<CutParams> = {
  name: 'scimitar-cut',
  durationMs: () => 320,
  draw(target: PixelTarget, t: number, swing: CutParams) {
    if (t < 0 || t >= 320) return;
    const p = besideFace(swing, SCIMITAR);
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const span = spanOf(p);
    // only the middle of the swing: a short hack, not a full circle
    const [V0, V1] = [0.3, 0.86];
    const head = V0 + (V1 - V0) * outCubic(seg(t, 0, SLASH_SWEEP_MS));
    const tail = V0 + (V1 - V0) * smoothstep(seg(t, HELD - 30, HELD + 110)) * 0.9;
    const cool = t < 75 ? 0 : t < 150 ? 1 : 2;
    const W = (p.width ?? 10) * 1.15;
    const eaten = crumbling(target, seg(t, HELD, HELD + 130) * 0.9, seed);
    const chip = (v: number) => rand01(seed, 31, Math.floor((V0 + v * (head - V0)) * 26)); // same notches while it grows
    if (head - tail > 0.02) {
      inked(eaten, at(ramp, L.dark), (b) => {
        arcBand(b, {
          ...bandOf(p),
          radius: p.radius + 1,
          from: p.from + span * tail,
          span: span * (head - tail),
          width: (v) => Math.max(1.5, W * Math.sin(Math.PI * clamp01(0.12 + 0.8 * v)) * (0.62 + 0.38 * chip(v))),
          paint: (q, v) => (chip(v) < 0.16 && q < 0.3 ? 0 : at(ramp, (q < 0.3 ? L.white : q < 0.58 ? L.hot : q < 0.82 ? L.bright : L.body) - cool)),
        });
      });
    }
    // chips knocked off the trail: two-pixel lumps that keep going the way the blade went
    for (let i = 0; i < 9; i++) {
      const v = randRange(V0 + 0.1, V1, seed, 32, i);
      const age = t - SLASH_SWEEP_MS * (v - V0) - 12;
      const life = randRange(150, 250, seed, 33, i);
      if (age < 0 || age >= life) continue;
      const from = slashPoint(p, p.from + span * v, p.radius - randRange(-3, 6, seed, 34, i));
      const a = headingAt(p, v) + randRange(-0.5, 0.5, seed, 35, i);
      const d = randRange(0.05, 0.11, seed, 36, i) * age;
      const x = Math.floor(from.x + Math.cos(a) * d);
      const y = Math.floor(from.y + Math.sin(a) * d + 0.0003 * age * age);
      const c = at(ramp, age < life * 0.4 ? L.hot : age < life * 0.7 ? L.bright : L.body);
      for (const [dx, dy] of i % 2 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0], [1, 1]]) target.put(x + dx, y + dy, c);
    }
  },
};

/** The scratches pass in front of the chin, and stand out farthest at the belly. */
const RUSTY: Aside = { ahead: 4, rise: -8, tall: 1 };

/** Distance from the arc, width, delay (ms), and where a missing tooth breaks the scratch (fractions of the swing). */
const SCRATCHES = [
  { dr: 1, w: 3.2, late: 0, gaps: [[0.27, 0.31], [0.74, 0.79]] },
  { dr: -5, w: 2.7, late: 9, gaps: [[0.4, 0.45], [0.85, 1.1]] },
  { dr: -10, w: 2.2, late: 18, gaps: [[-0.1, 0.22], [0.56, 0.62], [0.93, 1.1]] },
] as const;

export const rustyCut: FxEffect<CutParams> = {
  name: 'rusty-cut',
  durationMs: () => SLASH_MS,
  draw(target: PixelTarget, t: number, swing: CutParams) {
    if (t < 0 || t >= SLASH_MS) return;
    const p = besideFace(swing, RUSTY);
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const span = spanOf(p);
    const V0 = 0.08;
    // three teeth of the notched edge, each a scratch of its own, a little behind the one outside it
    SCRATCHES.forEach(({ dr, w, late, gaps }, k) => {
      const head = V0 + (1 - V0) * outCubic(seg(t, late, SLASH_SWEEP_MS + late * 0.4));
      const tail = V0 + (1 - V0) * smoothstep(seg(t, HELD - 20 * k, HELD + 190)) * 0.96;
      if (head - tail < 0.02) return;
      const cool = (t < 90 ? 0 : t < 170 ? 1 : 2) + (k > 0 ? 1 : 0);
      arcBand(crumbling(target, seg(t, HELD + 20, SLASH_MS), seed + k), {
        ...bandOf(p),
        radius: p.radius + dr,
        from: p.from + span * tail,
        span: span * (head - tail),
        width: (v) => Math.max(1.05, w * Math.sin(Math.PI * clamp01(0.1 + 0.85 * v))),
        paint: (q, v) => {
          const at0 = tail + v * (head - tail);
          if (gaps.some(([g0, g1]) => at0 > g0 && at0 < g1)) return 0;
          return at(ramp, Math.max(L.dim, (q < 0.45 ? L.white : L.bright) - cool));
        },
      });
    });
    // flakes of rust falling out of the scratches
    for (let i = 0; i < 8; i++) {
      const v = randRange(0.15, 0.98, seed, 44, i);
      const age = t - SLASH_SWEEP_MS * v;
      const life = randRange(180, 300, seed, 45, i);
      if (age < 0 || age >= life) continue;
      const from = slashPoint(p, p.from + span * v, p.radius - randRange(-1, 9, seed, 46, i));
      const x = from.x + randRange(-0.03, 0.03, seed, 47, i) * age;
      const y = from.y + 0.00055 * age * age;
      const c = at(ramp, age < life * 0.5 ? L.bright : L.body);
      target.put(x, y, c);
      target.put(x + 1, y, c);
    }
  },
};

export const ridingCut: FxEffect<CutParams> = {
  name: 'riding-cut',
  durationMs: () => SLASH_MS,
  draw(target: PixelTarget, t: number, p: CutParams) {
    if (t < 0 || t >= SLASH_MS) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const back = slashPoint(p, p.from, p.radius);
    const hit = { x: p.hit.x + 0.5, y: p.hit.y + 0.5 };
    const [vx, vy] = [hit.x - back.x, hit.y - back.y];
    const len = Math.hypot(vx, vy) || 1;
    const [ux, uy] = [vx / len, vy / len];
    // from in front of the rider's face to a little past the tip
    const s0 = len * 0.12;
    const s1 = len + 9;
    // it goes on into the target, but only for the blow itself; then it ends in front of it
    const reach = s1 - (s1 - len + 4) * seg(t, SLASH_SWEEP_MS + 25, SLASH_SWEEP_MS + 55);
    const head = s0 + (s1 - s0) * outCubic(seg(t, 0, SLASH_SWEEP_MS));
    const tail = s0 + (s1 - s0) * smoothstep(seg(t, HELD, HELD + 200)) * 0.97;
    const along = (s: number, off: number): [number, number] => [back.x + ux * s - uy * off, back.y + uy * s + ux * off];
    // after the hold the line parts: the cut opens
    const gap = Math.round(3 * smoothstep(seg(t, HELD - 10, HELD + 120)));
    const cool = t < 100 ? 0 : t < 190 ? 1 : 2;
    const b = crumbling(target, seg(t, HELD + 60, SLASH_MS) * 0.9, seed);
    inked(b, at(ramp, L.dim), (k) => {
      for (let s = tail; s <= Math.min(head, reach); s += 0.5) {
        const v = (s - s0) / (s1 - s0);
        const w = Math.max(0.5, 2.6 * Math.sin(Math.PI * v ** 1.7) * (reach < s1 ? clamp01((reach - s) / 9) : 1) * (1 - 0.6 * seg(t, HELD, HELD + 160)));
        for (let o = -w; o <= w; o += 0.5) {
          const [x, y] = along(s, o + (o < 0 ? -gap : gap));
          k.put(x, y, at(ramp, (Math.abs(o) < w * 0.55 ? L.white : L.hot) - cool));
        }
      }
    });
    // wind: thin lines alongside, going the same way
    [-10, -6.5, 6, 9.5].forEach((off, i) => {
      const age = t - 10 - i * 9;
      if (age < 0 || age > 190) return;
      const front = Math.min(reach, s0 + (s1 - s0) * clamp01(0.45 + age / 130));
      const l = randRange(12, 24, seed, 51, i) * (1 - seg(age, 60, 190));
      if (l < 2) return;
      const [x0, y0] = along(front - l, off);
      const [x1, y1] = along(front, off);
      line(target, x0, y0, x1, y1, (u, x, y) => (u < 0.4 && !checker(x, y) ? 0 : at(ramp, u > 0.7 ? L.hot : L.bright)));
    });
  },
};

/** The knight's sheet hangs in front of the face, and its top stays above his head. */
const CLEAVE: Aside = { ahead: 6, rise: 14, tall: 1.25 };

export const cleave: FxEffect<CutParams> = {
  name: 'cleave',
  durationMs: () => SLASH_MS,
  draw(target: PixelTarget, t: number, swing: CutParams) {
    if (t < 0 || t >= SLASH_MS) return;
    const p = besideFace(swing, CLEAVE, swing.hit.y);
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const span = spanOf(p);
    const head = outCubic(seg(t, 0, SLASH_SWEEP_MS));
    const tail = smoothstep(seg(t, HELD + 10, HELD + 200)) * 0.97;
    const W = (p.width ?? 10) * 1.9;
    const cool = t < 110 ? 0 : t < 200 ? 1 : 2;
    const eat = seg(t, HELD + 30, SLASH_MS - 20);
    const beat = Math.floor(t / 45);
    if (head - tail > 0.02) {
      const b = crumbling(target, eat * 0.95, seed);
      // the rim burns: tongues lean back off the outer edge
      for (let i = 0; i < 11; i++) {
        const v = (i + 0.6) / 11;
        if (v > head || v < tail || t < 25) continue;
        const a = p.from + span * v;
        const root = slashPoint(p, a, p.radius);
        const back = slashPoint(p, a - span * 0.07, p.radius + randRange(5, 9, seed, 51, i, beat) * Math.sin(Math.PI * clamp01(v * 0.9 + 0.1)));
        tongue(b, root, back, 0, 2, (u) => at(ramp, (u < 0.4 ? L.bright : L.body) - Math.min(1, cool)));
      }
      inked(b, at(ramp, L.shadow), (k) => {
        arcBand(k, {
          ...bandOf(p),
          radius: p.radius + 2,
          from: p.from + span * tail,
          span: span * (head - tail),
          width: (v) => Math.max(1.5, W * Math.sin(Math.PI * clamp01(0.05 + 0.87 * v ** 1.5)) ** 0.75),
          // a white-hot rim round a sheet that is almost black, with violet running through it
          paint: (q, _v, x, y) => {
            if (q < 0.13) return at(ramp, L.white - cool);
            if (q < 0.27) return at(ramp, L.hot - cool);
            if (q < 0.42) return at(ramp, L.bright - cool);
            const vein = noise2(x * 0.32, y * 0.32, seed + 5);
            if (q > 0.7 && !dither(x, y, 1.9 - q * 1.35)) return 0;
            return at(ramp, vein > 0.62 ? L.body : vein > 0.42 ? L.dim : L.dark);
          },
        });
      });
    }
  },
};

/** The ogre's mace: the ball without and with its spikes (sprite px), and when it goes on from the body into the ground (ms after contact). */
export const MACE_BALL = 8;
export const MACE_REACH = 11.5;
export const SLAM_MS = 90;

/** The spiked ball as a silhouette; paint(q): 0 centre … 1 edge. */
export function maceBall(target: PixelTarget, c: Point, turn: number, grow: number, paint: (q: number) => number): void {
  burst(target, c.x, c.y, Array.from({ length: 9 }, (_, i) => ({ a: turn + (i / 9) * TAU, r: (i % 2 ? MACE_REACH : MACE_REACH - 1) * grow })), MACE_BALL * grow, paint);
}

/** The ball's way from the drawing at the shins (the end of the arc) to the ground, and about its own radius: a fraction of the arc. */
const LAND = 0.1;

/** Where the ball is left standing in its own trail (fractions of the swing up to the contact), oldest first. */
const GHOSTS = [0.32, 0.66] as const;

/** The ball's way passes in front of the face, and stands a little taller so that it still starts up at the mace. */
const MAUL: Aside = { ahead: 8, rise: -12, tall: 1.2 };

export const maul: FxEffect<CutParams> = {
  name: 'maul',
  durationMs: () => SLASH_MS,
  draw(target: PixelTarget, t: number, swing: CutParams) {
    if (t < 0 || t >= SLASH_MS) return;
    const p = besideFace(swing, MAUL);
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const span = spanOf(p);
    const V0 = 0.08;
    const toHit = Math.atan2(p.hit.y - p.centre.y, p.hit.x - p.centre.x);
    const vHit = clamp01((p.dir > 0 ? wrapAngle(toHit - p.from) : wrapAngle(p.from - toHit)) / Math.abs(span));
    // a weight: it gathers speed, stops dead on the body, then goes on down with the drawings (first the shins, then the ground), ending on top of the ball
    const fall = seg(t, SLASH_SWEEP_MS + SLAM_MS / 2 - 18, SLASH_SWEEP_MS + SLAM_MS / 2);
    const land = seg(t, SLASH_SWEEP_MS + SLAM_MS / 2, SLASH_SWEEP_MS + SLAM_MS);
    const head = t < SLASH_SWEEP_MS ? lerp(V0, vHit, clamp01(t / SLASH_SWEEP_MS) ** 1.5) : lerp(vHit, 1 - LAND, fall * fall) + LAND * land;
    // the upper part goes first: it hangs in front of the face
    const tail = lerp(V0, 0.98, smoothstep(seg(t, SLASH_SWEEP_MS + 12, SLASH_SWEEP_MS + 150)));
    // and the side towards the target draws in at once, for the same reason: a face that leans into the swing is free again 50 ms after the hit
    const drawnIn = smoothstep(seg(t, SLASH_SWEEP_MS + 6, SLASH_SWEEP_MS + 44));
    const mid = p.radius - MACE_REACH;
    const ballAt = (v: number): Point => slashPoint(p, p.from + span * v, mid);
    const cool = t < 110 ? 0 : t < 180 ? 1 : 2;
    const W = 2 * MACE_BALL + 3;
    if (head - tail > 0.02) {
      inked(crumbling(target, seg(t, HELD + 20, HELD + 170) * 0.95, seed), at(ramp, L.shadow), (b) => {
        arcBand(b, {
          ...bandOf(p),
          radius: mid + W / 2,
          from: p.from + span * tail,
          span: span * (head - tail),
          width: () => W,
          paint: (q, v, x, y) => {
            const o = (q - 0.5) * 2; // −1 outer … 1 inner edge
            const wide = 0.34 + 0.66 * v ** 0.6 - 0.16 * rand01(seed, 61, Math.floor((tail + v * (head - tail)) * 60), o > 0 ? 1 : 0); // blunt, ragged sides
            if (o > wide || o < -wide * (1 - 0.5 * drawnIn) || (v < 0.3 && !dither(x, y, 0.35 + v * 2.4))) return 0;
            // three grooves, one per row of spikes
            const groove = Math.min(...[-0.62, 0.02, 0.6].map((g) => Math.abs(o - g * wide)));
            if (groove < 0.13) return at(ramp, (v > 0.72 ? L.hot : v > 0.35 ? L.bright : L.body) - cool);
            return at(ramp, noise2(x * 0.3, y * 0.3, seed + 3) > 0.6 ? L.body - Math.min(1, cool) : L.dim - (v < 0.35 ? 1 : 0));
          },
        });
      });
    }
    GHOSTS.forEach((g, i) => {
      const v = lerp(V0, vHit, g);
      if (head < v + 0.02) return;
      const b = crumbling(target, seg(t, SLASH_SWEEP_MS + 14 - i * 14, SLASH_SWEEP_MS + 54 - i * 18), seed + i); // the lower one hangs beside the face
      inked(b, at(ramp, L.shadow), (k) => maceBall(k, ballAt(v), i * 0.5, 0.86 + 0.08 * i, (q) => at(ramp, (q < 0.55 ? L.bright : L.body) - (i === 0 ? 1 : 0))));
    });
    // the ball itself, until the hit drawing has it
    if (t < SLASH_SWEEP_MS) inked(target, at(ramp, L.shadow), (k) => maceBall(k, ballAt(head), t / 40, 1, (q) => at(ramp, q < 0.5 ? L.white : L.hot)));
    // dirt it carried along
    for (let i = 0; i < 7; i++) {
      const v = randRange(0.15, 0.7, seed, 62, i);
      const age = t - SLASH_SWEEP_MS * v ** 0.67;
      const life = randRange(170, 260, seed, 63, i);
      if (age < 0 || age >= life) continue;
      const from = slashPoint(p, p.from + span * v * vHit, mid + randRange(-8, 6, seed, 64, i));
      const x = from.x + randRange(-0.03, 0.02, seed, 65, i) * age;
      const y = from.y + 0.0006 * age * age;
      for (const [dx, dy] of i % 2 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0]]) target.put(x + dx, y + dy, at(RAMPS.earth, dy ? L.body : L.bright));
    }
  },
};
