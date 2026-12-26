/**
 * Slump: a defeated heavy, hairy body goes down in one piece. The knees give way, it drops on its belly and is pressed flat; the
 * thud blows the bristles out of the hide. The cleaver flies up out of the hand, tumbles back over him, comes down last and sticks in the
 * ground between two tusks, where he stood: clear of the player's feet. Nothing breaks and there is no dust: that is collapse (ogre).
 * When it is not held out in front (drawn back, hanging down) it goes down with him and the thud throws it up: never two cleavers at once.
 *
 *   0 ──hold (the sprite itself)── jolt ──knees──▶ belly, thud ──bristles, the hide falls apart──▶ bodyMs ──cleaver and tusks──▶ DEFEAT_MS
 *
 * draw(buf, t, params) is a pure function of its arguments. The body is the sprite's own pixels, sampled, never blended.
 */
import { masked, type PixelTarget } from '../buffer';
import { at, fitRamp, L, RAMPS, type Packed } from '../color';
import { TAU, clamp01, lerp, outCubic, seg } from '../ease';
import { linePixels } from '../raster';
import { noise2, randRange } from '../rng';
import type { FxEffect } from '../types';
import { crumbling, inked, palette } from './enemy/brush';
import { DEFEAT_HOLD_MS, DEFEAT_MS, insideBounds, type DefeatParams } from './defeatCommon';

/** The rim of the body is lit until here (two frames at 60 fps after the hold). */
const JOLT_END_MS = DEFEAT_HOLD_MS + 33;
const KNEES_MS = 122;
/** The belly hits the ground. */
export const THUD_MS = 188;
/** The cleaver is back on the ground: before the next enemy comes. */
const STUCK_MS = 272;
/** Bristles that fly: the first few when the knees hit, the rest at the thud. */
const BRISTLES = { knees: 8, all: 58 } as const;
/** Share of the height that is legs. */
const LEGS = 0.3;

/** The rest of the cleaver, behind the line of the snout (px): goes with it. */
const CLEAVER_IN_FRONT_OF_BODY = 8;
/** Fewer cells than this in front of the snout: the cleaver is not held out there. */
const HELD_CELLS = 40;
/** Where the cleaver sticks, behind the line of the snout (px): over his front foot. */
const STUCK_BEHIND_SNOUT = 16;

// his own cleaver (the strike drawing) turned point down, the teeth on the enemy's side. Digits: levels of the ramp in use; g h: grip, b: rusty blade, r: old stains
const CLEAVER: readonly string[] = [
  '....hg.....', '....hh.....', '....hg.....', '....gg.....', '..hhhhhhg..', '..2222222..', '..2222222..', '..3222222..', '..22222223.', '..b22222234', '..b2222234.',
  '..bbb2223..', '..bb22b334.', '.5bbbbb2345', '.5bbrbb234.', '.5rrrrb23..', '.5brrrb334.', '.5brrbb2345', '.5bbb2b3454', '.5bbbb3454.', '.5bbb3454..', '5bbb555....',
  '5b555......', '555........',
];
/** From its point to the middle of the drawing (px). */
const CLEAVER_MIDDLE = 12;
const TUSKS: readonly (readonly string[])[] = [
  ['5....', '64...', '.64..', '.6543', '..543'],
  ['....5', '...64', '...6.', '4564.', '455..'],
];
/** A glyph turned about its middle. */
function turned(target: PixelTarget, x: number, y: number, rows: readonly string[], colours: Readonly<Record<string, Packed>>, turn: number): void {
  const [w, h] = [rows[0].length, rows.length];
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const R = Math.ceil(Math.hypot(w, h) / 2);
  for (let j = -R; j <= R; j++) {
    for (let i = -R; i <= R; i++) {
      const ch = rows[Math.floor(-sin * (i + 0.5) + cos * (j + 0.5) + h / 2)]?.[Math.floor(cos * (i + 0.5) + sin * (j + 0.5) + w / 2)] ?? '.';
      if (ch !== '.') target.put(Math.round(x) + i, Math.round(y) + j, colours[ch]);
    }
  }
}

interface Hide {
  readonly x0: number;
  readonly w: number;
  readonly h: number;
  /** the body without the cleaver, row by row from the top */
  readonly px: Uint32Array;
  /** where the cleaver is held; null = not out in front */
  readonly cleaver: { readonly x: number; readonly y: number } | null;
  /** the front of the snout and the middle of the body */
  readonly snout: number;
  readonly mid: number;
}
const known = new WeakMap<DefeatParams, Hide>();

function skin(p: DefeatParams): Hide {
  const old = known.get(p);
  if (old) return old;
  const { pixels, top, bottom } = p.body;
  const f = -p.dir;
  const h = bottom - top + 1;
  // what sticks out in front of the snout lower down is the cleaver (131 cells or more in every drawing of the boar, or none)
  const high = pixels.filter((b) => b.y < top + h * 0.45);
  const snout = high.reduce((n, b) => (b.x * f > n * f ? b.x : n), high[0]?.x ?? 0);
  const held = pixels.filter((b) => b.x * f > snout * f);
  const [y0, y1] = [Math.min(...held.map((b) => b.y)), Math.max(...held.map((b) => b.y))];
  const out = held.length >= HELD_CELLS;
  const body = out ? pixels.filter((b) => b.x * f <= snout * f - (b.y >= y0 && b.y <= y1 ? CLEAVER_IN_FRONT_OF_BODY : 0)) : pixels;
  const point = held.reduce((n, b) => (b.x * f > n * f ? b.x : n), snout);
  const cleaver = out ? { x: point - f * CLEAVER_MIDDLE, y: (y0 + y1) / 2 } : null;
  const xs = body.map((b) => b.x);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const w = x1 - x0 + 1;
  const px = new Uint32Array(w * h);
  for (const b of body) px[(b.y - top) * w + b.x - x0] = b.c;
  const hide = { x0, w, h, px, cleaver, snout, mid: (x0 + x1 + 1) / 2 };
  known.set(p, hide);
  return hide;
}

export const slump: FxEffect<DefeatParams> = {
  name: 'slump',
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
    const f = -p.dir;
    const s = skin(p);
    const inside = insideBounds(p.bounds);
    const air = masked(buf, (x, y) => y <= ground && inside(x, y));

    if (t < JOLT_END_MS) {
      for (const b of p.body.pixels) buf.put(b.x, b.y, b.edge ? at(ramp, L.white) : b.c);
      return;
    }

    // the body: legs and trunk are pressed together one after the other, the head goes forward and down
    if (t < p.bodyMs) {
      const legs = lerp(1, 0.1, seg(t, JOLT_END_MS, KNEES_MS) ** 2);
      const trunk = lerp(1, 0.46, seg(t, KNEES_MS - 12, THUD_MS) ** 2) * (t >= THUD_MS && t < THUD_MS + 25 ? 0.86 : 1);
      const lean = f * 15 * seg(t, JOLT_END_MS + 10, THUD_MS) ** 2;
      const wide = 1 + 0.2 * seg(t, KNEES_MS, THUD_MS) ** 2;
      const legH = LEGS * s.h * legs;
      const all = legH + (1 - LEGS) * s.h * trunk;
      const gone = seg(t, THUD_MS + 14, p.bodyMs - 4);
      for (let up = 0; up < all; up++) {
        const from = up < legH ? up / legs : LEGS * s.h + (up - legH) / trunk;
        const row = s.h - 1 - Math.floor(from);
        if (row < 0) break;
        const shift = lean * (from / s.h);
        for (let x = Math.floor(s.mid - (s.w / 2) * wide) - 1; x <= s.mid + (s.w / 2) * wide + 1; x++) {
          const col = Math.floor((x + 0.5 - s.mid) / wide + s.mid) - s.x0;
          const c = col < 0 || col >= s.w ? 0 : s.px[row * s.w + col];
          if (!c) continue;
          const [px, py] = [Math.round(x + shift), ground - up];
          // the hide falls apart from the top down
          const left = gone === 0 ? 1 : noise2(px * 0.32, py * 0.32, seed + 3) * 0.55 + 0.6 * (1 - up / all) - gone * 1.2 + 0.05;
          if (left > 0) air.put(px, py, left < 0.1 ? at(ramp, L.dim) : left < 0.2 ? at(ramp, L.dark) : c);
        }
      }
    }

    // bristles: stiff straight hairs, a few when the knees hit, at the thud all round out of the hide; they fly the way they point
    for (let i = 0; i < BRISTLES.all; i++) {
      const big = i >= BRISTLES.knees;
      const age = t - (big ? THUD_MS : KNEES_MS);
      const life = randRange(60, big ? 128 : 90, seed, 51, i);
      if (age < 0 || age >= life) continue;
      const side = big ? randRange(-1, 1, seed, 52, i) : i % 2 ? 1 : -1;
      const a = -TAU / 4 + side * 1.25 + randRange(-0.25, 0.25, seed, 53, i);
      const v = randRange(0.1, big ? 0.34 : 0.16, seed, 54, i);
      const far = (v * (1 - Math.exp(-age * 0.011))) / 0.011;
      const x = s.mid + f * 5 + side * s.w * 0.42 + Math.cos(a) * far;
      const y = ground - (big ? 12 * (1 - 0.7 * side * side) : 2) + Math.sin(a) * far + 0.00065 * age * age;
      // it turns over and comes down lying flat
      const now = a + (side < 0 ? -1 : 1) * 1.5 * clamp01(age / life) ** 2;
      const long = randRange(4, 8, seed, 55, i) * (age > life * 0.7 ? 0.6 : 1);
      const px = linePixels(Math.floor(x), Math.floor(Math.min(y, ground)), Math.floor(x + Math.cos(now) * long), Math.floor(Math.min(y + Math.sin(now) * long, ground)));
      const pale = i % 3 === 0 ? 1 : 0;
      px.forEach(([qx, qy], j) => {
        const q = j / px.length;
        const c = at(ramp, (q < 0.35 ? L.dark : q < 0.75 ? L.dim : L.body) + pale);
        air.put(qx, qy, c);
        if (q < 0.5) air.put(qx + 1, qy, at(ramp, L.dark));
      });
    }

    const late = seg(t, 500, 680);
    const to = { x: s.snout - f * STUCK_BEHIND_SNOUT, y: ground - 6 };
    // the tusks: they break off at the thud, hop back once, one on each side of where the cleaver will be, and lie still
    const ivory = palette(RAMPS.bone);
    [0, 1].forEach((i) => {
      const age = t - THUD_MS;
      if (age < 0) return;
      const k = clamp01(age / 95);
      const x = lerp(s.snout + f * 6, to.x + f * (i ? 10 : -10), outCubic(k));
      const y = ground - 2 - 12 * 4 * k * (1 - k) * (i ? 0.7 : 1);
      inked(crumbling(air, late, seed + 30 + i), at(RAMPS.bone, L.shadow), (q) => turned(q, x, y, TUSKS[i], ivory, k < 1 ? (i ? 1 : -1) * 5 * (1 - k) : 0));
    });

    // the cleaver: up out of the hand as it was held, level, over backwards, down, and it sticks
    const start = s.cleaver ? JOLT_END_MS : THUD_MS;
    if (t < start) return;
    const iron = { ...palette(RAMPS.iron), g: at(RAMPS.earth, L.dark), h: at(RAMPS.earth, L.body), b: at(RAMPS.earth, L.dim), r: at(RAMPS.rust, L.dim) };
    const k = seg(t, start, STUCK_MS);
    const from = s.cleaver ?? { x: s.snout - f * 10, y: ground - 10 };
    const x = lerp(from.x, to.x, k);
    const y = lerp(from.y, to.y, k) - s.h * (s.cleaver ? 0.46 : 0.3) * 4 * k * (1 - k);
    const shake = t >= STUCK_MS && t < STUCK_MS + 70 ? 0.16 * Math.sin((t - STUCK_MS) * 0.16) * (1 - seg(t, STUCK_MS, STUCK_MS + 70)) : 0;
    inked(crumbling(air, late, seed + 33), at(RAMPS.iron, L.shadow), (q) => turned(q, x, y, CLEAVER, iron, -f * TAU * lerp(0.25, 1.035, k) + shake));
  },
};
