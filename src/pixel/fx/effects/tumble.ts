/**
 * Tumble: a defeated body of stones comes apart at its joints. The joints light up, then whole round boulders come loose, the head first
 * and the feet last; each drops to the ground. The ones with room to roll do so, each to its own side and well apart; the rest break on
 * the ground, so that what one sees when the next enemy comes is a few stones rolling and not a heap.
 *
 *   0 ──hold (the sprite itself)── joints lit ──loose from the head down── nothing stands ──▶ bodyMs ──they roll out and crumble──▶ DEFEAT_MS
 *
 * draw(buf, t, params) is a pure function of its arguments.
 */
import { masked, type PixelTarget } from '../buffer';
import { at, fitRamp, L, RAMPS, type Ramp } from '../color';
import { clamp01, lerp, outCubic, seg } from '../ease';
import { disc } from '../raster';
import { noise2, rand01, randRange } from '../rng';
import type { FxEffect } from '../types';
import { crumbling, dustPuff, inked } from './enemy/brush';
import { DEFEAT_HOLD_MS, DEFEAT_MS, insideBounds, type DefeatParams } from './defeatCommon';

/** The joints are lit until here (two frames at 60 fps after the hold). */
export const JOINTS_END_MS = DEFEAT_HOLD_MS + 33;
/** The last boulder comes loose this long before bodyMs. */
const LAST_MS = 80;
/** No two next to each other let go together: up to this much earlier. */
const APART_MS = 45;
/** From the very top down to the ground; from lower down it is quicker. */
const FALL_MS = 95;
const ROLL_MS = 420;
/** Between two stones that roll there are at least this many px in the end; the others break up within BREAK_MS of the ground. */
const GAP = 4;
const BREAK_MS = 80;
/** Radius of a boulder (sprite px), and how many there are at most. */
const SIZE = { max: 7.6, min: 2.6, count: 30 } as const;

interface Boulder {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly loose: number;
  readonly lands: number;
  /** rows down until it lies on the ground */
  readonly drop: number;
  /** how far it gets, to its own side */
  readonly reach: number;
  /** it rolls on; otherwise it breaks where it lands */
  readonly rolls: boolean;
}
interface Joint {
  /** the boulder this pixel belongs to, and whether it is part of its round shape */
  readonly of: number;
  readonly round: boolean;
  readonly seam: boolean;
}
interface Plan {
  readonly boulders: readonly Boulder[];
  /** one for every pixel of the body */
  readonly joints: readonly Joint[];
}

/** Which boulders a body is made of: the same for the whole effect, so it is worked out once per set of parameters. */
const plans = new WeakMap<DefeatParams, Plan>();

function takeApart(p: DefeatParams): Plan {
  const known = plans.get(p);
  if (known) return known;
  const seed = p.seed ?? 1;
  const { pixels, top, bottom } = p.body;
  let [left, right] = [Infinity, -Infinity];
  for (const b of pixels) [left, right] = [Math.min(left, b.x), Math.max(right, b.x)];
  // a grid with an empty border
  const [W, H] = [right - left + 3, bottom - top + 3];
  const free = new Uint8Array(W * H);
  for (const b of pixels) free[(b.y - top + 1) * W + b.x - left + 1] = 1;
  // the largest circle that still fits into what is left of the body, again and again: head, shoulders, belly, then the limbs
  const found: { x: number; y: number; r: number }[] = [];
  const deep = new Float32Array(W * H);
  while (found.length < SIZE.count) {
    let best = 0;
    for (let i = W; i < W * H; i++) deep[i] = free[i] ? Math.min(deep[i - 1] + 1, deep[i - W] + 1, deep[i - W - 1] + 1.4, deep[i - W + 1] + 1.4) : 0;
    for (let i = W * (H - 1) - 1; i >= 0; i--) {
      if (!free[i]) continue;
      deep[i] = Math.min(deep[i], deep[i + 1] + 1, deep[i + W] + 1, deep[i + W + 1] + 1.4, deep[i + W - 1] + 1.4);
      if (Math.min(deep[i], SIZE.max) > Math.min(deep[best], SIZE.max)) best = i;
    }
    const r = Math.min(deep[best], SIZE.max);
    if (r < SIZE.min) break;
    const [cx, cy] = [best % W, Math.floor(best / W)];
    found.push({ x: cx + left - 1, y: cy + top - 1, r });
    for (let i = 0; i < W * H; i++) if (Math.hypot((i % W) - cx, Math.floor(i / W) - cy) < r) free[i] = 0;
  }
  const owner = new Int16Array(W * H).fill(-1);
  const inside = new Uint8Array(W * H);
  for (const b of pixels) {
    const k = (b.y - top + 1) * W + b.x - left + 1;
    let near = Infinity;
    found.forEach((c, i) => {
      const d = Math.hypot(b.x - c.x, b.y - c.y) - c.r;
      if (d < near) [near, owner[k], inside[k]] = [d, i, d < 0 ? 1 : 0];
    });
  }
  const joints = pixels.map((b): Joint => {
    const k = (b.y - top + 1) * W + b.x - left + 1;
    const seam = [k - 1, k + 1, k - W, k + W].some((n) => owner[n] >= 0 && owner[n] !== owner[k]);
    return { of: owner[k], round: inside[k] === 1, seam };
  });
  const highest = Math.max(1, ...found.map((c) => bottom - c.y - c.r));
  // the largest come first (that is how they were found) and take their room
  const rolling: { x: number; r: number }[] = [];
  const boulders = found.map((c, i): Boulder => {
    const drop = Math.max(0, bottom - c.y - Math.floor(c.r));
    const loose = Math.max(JOINTS_END_MS, lerp(JOINTS_END_MS, p.bodyMs - LAST_MS, clamp01((c.y - top) / (bottom - top))) - APART_MS * rand01(seed, 73, i));
    const side = (c.x - (left + right) / 2) / ((right - left) / 2 || 1); // −1 … 1
    const reach = side * 26 + p.dir * 9 + randRange(-8, 8, seed, 74, i);
    const rolls = rolling.every((o) => Math.abs(o.x - c.x - reach) > o.r + c.r + GAP);
    if (rolls) rolling.push({ x: c.x + reach, r: c.r });
    return {
      ...c, drop, loose,
      lands: loose + FALL_MS * Math.sqrt(Math.min(1, drop / highest)),
      reach, rolls,
    };
  });
  const plan = { boulders, joints };
  plans.set(p, plan);
  return plan;
}

/** A roundish stone lit from the upper left, as dull as he was; its dents, its crack and its moss turn with it, the light does not. */
function boulder(target: PixelTarget, x: number, y: number, r: number, turn: number, i: number, ramp: Ramp, seed: number): void {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  disc(target, x + 0.5, y + 0.5, r, (d, px, py) => {
    const [dx, dy] = [px - x, py - y];
    const [u, v] = [(cos * dx + sin * dy) / r, (-sin * dx + cos * dy) / r];
    if (d > 1.06 - 0.34 * noise2(u * 1.7 + 30, v * 1.7 + 30, seed + 1)) return 0;
    if (r > 4 && i % 2 === 0 && Math.abs(v - 0.3 + 0.22 * Math.sin(u * 7)) * r < 0.55 && u > -0.5 && u < 0.6) return at(ramp, L.shadow);
    const light = (-dx - 1.3 * dy) / (1.64 * r) + 0.55 * (noise2(u * 2.4 + 20, v * 2.4 + 20, seed) - 0.5);
    if (i % 7 === 3 && Math.hypot(u - 0.5, v - 0.45) < 0.26) return at(RAMPS.moss, light > 0 ? L.body : L.dim);
    return at(ramp, light > 0.76 ? L.hot : light > 0.46 ? L.bright : light > 0.02 ? L.body : light > -0.45 ? L.dim : L.dark);
  });
}

export const tumble: FxEffect<DefeatParams> = {
  name: 'tumble',
  durationMs: () => DEFEAT_MS,
  draw(buf: PixelTarget, t: number, p: DefeatParams) {
    if (t < 0 || t >= DEFEAT_MS) return;
    if (t < DEFEAT_HOLD_MS) {
      for (const b of p.body.pixels) buf.put(b.x, b.y, b.c);
      return;
    }
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const ground = p.body.bottom;
    const { boulders, joints } = takeApart(p);
    const onStage = insideBounds(p.bounds);
    const air = masked(buf, (x, y) => y <= ground && onStage(x, y));
    const rim = at(ramp, L.shadow);

    // what still stands: first the lit joints, then round stones with dark gaps between them
    p.body.pixels.forEach((b, i) => {
      const j = joints[i];
      if (t < JOINTS_END_MS) return buf.put(b.x, b.y, j.seam ? at(ramp, t < DEFEAT_HOLD_MS + 17 ? L.white : L.hot) : b.c);
      if (j.of >= 0 && t < boulders[j.of].loose) buf.put(b.x, b.y, j.round && !j.seam ? b.c : rim);
    });
    if (t < JOINTS_END_MS) return;

    boulders.forEach((c, i) => {
      const age = t - c.lands;
      if (age < 0 || c.r < 5) return;
      const r = Math.min(c.r * 0.55, 1.5 + age * 0.04);
      for (const side of [-1, 1]) {
        dustPuff(air, c.x + side * (c.r + 0.035 * age), ground - r * 0.6, r, { ground, thin: 0.3 + 0.7 * seg(age, 40, 260), ramp, seed: seed + 13 * i + side });
      }
    });
    // the ones that came loose first lie in front
    for (let i = boulders.length - 1; i >= 0; i--) {
      const c = boulders[i];
      if (t < c.loose) continue;
      const fall = c.lands > c.loose ? clamp01((t - c.loose) / (c.lands - c.loose)) : 1;
      const far = c.reach * outCubic(clamp01((t - c.loose) / ROLL_MS));
      // one low hop after a long fall
      const hop = clamp01((t - c.lands) / 110);
      const y = c.y + c.drop * fall * fall - Math.min(5, c.drop * 0.09) * 4 * hop * (1 - hop);
      const late = c.rolls ? seg(t, 330 + 90 * rand01(seed, 75, i), 560) : seg(t, c.lands, c.lands + BREAK_MS);
      inked(crumbling(air, late, seed + 40 + i), rim, (q) => boulder(q, Math.round(c.x + far), Math.round(y), c.r - 0.5, far / c.r, i, ramp, seed + i));
    }
  },
};
