/**
 * Unhorse: a defeated rider of bones on a black horse. The rider falls to pieces, skull, chest, arm, sword and shield drop to the
 * ground; the horse under him turns to black smoke from the hooves up; its red eye hangs in the smoke and goes out last.
 *
 *   0 ──hold (the sprite itself)── the bones flash ──they drop, the horse smokes away hooves → ears──▶ bodyMs ──smoke thins, eye──▶ DEFEAT_MS
 *
 * draw(buf, t, params) is a pure function of its arguments. What is what is read off the drawing, in any pose (sortOut): the skull is its
 * top, the steel rim finds the shield, the sword is low in front, the rest that is pale is the rider, the bright red spot on the head is
 * the horse's eye, everything else is the horse. The pieces are cut out of the drawing; only the arm bone and the shield lying flat are
 * drawn here.
 */
import type { BodyPixel } from '../body';
import { masked, type PixelTarget } from '../buffer';
import { at, fitRamp, L, packRgb, RAMPS, unpack, type Packed, type Ramp } from '../color';
import { clamp01, lerp, outCubic, seg } from '../ease';
import { disc } from '../raster';
import { noise2, rand01, randRange } from '../rng';
import type { FxEffect } from '../types';
import { crumbling, inked, palette } from './enemy/brush';
import { DEFEAT_HOLD_MS, DEFEAT_MS, insideBounds, type DefeatParams } from './defeatCommon';

/** The rider is lit until here (two frames at 60 fps after the hold), then he comes apart. */
export const FLASH_END_MS = DEFEAT_HOLD_MS + 33;
const SMOKE = RAMPS.ash;
/** The eye is out: just before the next enemy comes. */
const EYES_MS = 296;

// digits: bone or iron; letters: see `letters`
const SHIELD_FLAT: readonly string[] = ['.....444444444.....', '..444rrbrbccbc433..', '.4rrbrb55565bccbc2.', '.3brrbcb444bcbbcb2.', '..332bcbcbcbcb222..', '.....222222211.....'];
const ARM: readonly string[] = ['.56.......55.', '5655544455554', '.54.......44.'];
/** The shield from the front: first and last column of each row. It has the same size and shape in every drawing. */
const SHIELD: readonly (readonly [number, number])[] = [
  [5, 8], [3, 10], [2, 11], [1, 12], [1, 13], [0, 14], [0, 15], [0, 15], [0, 15], [0, 15],
  [0, 15], [0, 15], [0, 15], [0, 15], [1, 15], [1, 14], [2, 14], [2, 13], [3, 12], [5, 11],
];
/** Rows above the ground (the horse stands still, so these hold in every drawing): the rider's belt, the horse's back under the shield. */
const BELT = 50;
const BACK = 41;
/** What the horse looks like where the rider was in front of it. */
const HIDDEN = packRgb(14, 13, 12);

const FALL_MS = 135;

/** A part of the rider: its pixels in a box (0 = empty) and the middle of the box. */
interface Piece {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly data: readonly Packed[];
}
const fromRows = (x: number, y: number, rows: readonly string[], colours: Readonly<Record<string, Packed>>): Piece => ({
  x, y, w: rows[0].length, h: rows.length, data: rows.flatMap((row) => [...row].map((ch) => (ch === '.' ? 0 : colours[ch]))),
});
/** The biggest patch of pixels that hang together: what is left over would float beside the piece. */
function biggest(pixels: readonly BodyPixel[]): BodyPixel[] {
  const rest = new Map(pixels.map((b) => [`${b.x},${b.y}`, b]));
  let best: BodyPixel[] = [];
  for (const start of pixels) {
    if (!rest.delete(`${start.x},${start.y}`)) continue;
    const patch = [start];
    for (const b of patch) {
      for (let k = 0; k < 9; k++) {
        const next = `${b.x + (k % 3) - 1},${b.y + Math.floor(k / 3) - 1}`;
        const q = rest.get(next);
        if (q && rest.delete(next)) patch.push(q);
      }
    }
    if (patch.length > best.length) best = patch;
  }
  return best;
}
/** The colour of bone, iron, wood or blood that comes nearest to the drawing's. Not ash: that is the burnt horse (defeat.test.ts). */
function nearest(c: Packed, ramp: Ramp): Packed {
  const [r, g, b] = unpack(c);
  const off = (o: Packed) => {
    const [x, y, z] = unpack(o);
    return (x - r) ** 2 + (y - g) ** 2 + (z - b) ** 2;
  };
  return [RAMPS.bone, RAMPS.iron, RAMPS.earth, RAMPS.blood, ramp].flatMap((q) => [...q]).reduce((m, o) => (off(o) < off(m) ? o : m));
}
/** A piece of the drawing. It is repainted in the colours of the effect, because the body itself is gone. */
function cutOut(all: readonly BodyPixel[], ramp: Ramp): Piece | null {
  const pixels = biggest(all);
  if (!pixels.length) return null;
  const [xs, ys] = [pixels.map((b) => b.x), pixels.map((b) => b.y)];
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - x0 + 1, Math.max(...ys) - y0 + 1];
  const data = new Array<Packed>(w * h).fill(0);
  for (const b of pixels) data[(b.y - y0) * w + b.x - x0] = nearest(b.c, ramp);
  return { x: x0 + w / 2, y: y0 + h / 2, w, h, data };
}

/** A piece turned about its middle; the smallest box keeps its rows whole. */
function turned(target: PixelTarget, x: number, y: number, { w, h, data }: Piece, turn: number): void {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const R = Math.ceil(Math.hypot(w, h) / 2);
  for (let j = -R; j <= R; j++) {
    for (let i = -R; i <= R; i++) {
      const row = Math.floor(-sin * (i + 0.5) + cos * (j + 0.5) + h / 2);
      const col = Math.floor(cos * (i + 0.5) + sin * (j + 0.5) + w / 2);
      const c = row >= 0 && row < h && col >= 0 && col < w ? data[row * w + col] : 0;
      if (c) target.put(Math.round(x) + i, Math.round(y) + j, c);
    }
  }
}

interface Parts {
  readonly horse: readonly BodyPixel[];
  readonly rider: readonly BodyPixel[];
  readonly eyes: readonly { x: number; y: number }[];
  readonly skull: Piece | null;
  readonly chest: Piece | null;
  readonly shield: Piece | null;
  readonly sword: Piece | null;
  /** the way the blade lies in the drawing (rad) */
  readonly slope: number;
}
const known = new WeakMap<DefeatParams, Parts>();

function sortOut(p: DefeatParams): Parts {
  const old = known.get(p);
  if (old) return old;
  const { pixels, top, bottom: ground } = p.body;
  const xs = pixels.map((b) => b.x);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const crown = pixels.filter((b) => b.y < top + 4);
  const skullX = Math.round(crown.reduce((n, b) => n + b.x, 0) / crown.length);
  const luma = (c: Packed) => {
    const [r, g, b] = unpack(c);
    return 0.3 * r + 0.59 * g + 0.11 * b;
  };
  const key = (x: number, y: number) => (y + 512) * 4096 + x + 512;

  // the shield is where its rim meets the most steel
  const grey = (c: Packed) => {
    const [r, g, b] = unpack(c);
    return Math.max(r, g, b) - Math.min(r, g, b) < 16;
  };
  const steel = new Set(pixels.filter((b) => grey(b.c) && luma(b.c) > 62).map((b) => key(b.x, b.y)));
  let at0 = { x: left, y: top, met: -1 };
  for (let y = top + 8; y <= ground - SHIELD.length; y++) {
    for (let x = left; x <= right - 15; x++) {
      const met = SHIELD.reduce((n, [a, b], j) => n + (steel.has(key(x + a, y + j)) ? 1 : 0) + (steel.has(key(x + b, y + j)) ? 1 : 0), 0);
      if (met > at0.met) at0 = { x, y, met };
    }
  }
  // with its black outline
  const inRow = (b: BodyPixel, dy: number, wide: number) => {
    const row = SHIELD[b.y - at0.y + dy];
    return !!row && b.x >= at0.x + row[0] - wide && b.x <= at0.x + row[1] + wide;
  };
  const inShield = (b: BodyPixel) => inRow(b, 0, 1) || inRow(b, -1, 0) || inRow(b, 1, 0);

  const horse: BodyPixel[] = [];
  const [red, skull, chest, shield, sword, bones]: BodyPixel[][] = [[], [], [], [], [], []];
  for (const b of pixels) {
    const [r, g] = unpack(b.c);
    const up = ground - b.y;
    if (inShield(b)) shield.push(b);
    else if (b.x < left + 15 && up > 20 && up < 39) sword.push(b);
    else if (b.y < top + 15 && Math.abs(b.x - skullX) <= 7 && !(r > 50 && r > 1.7 * g)) skull.push(b);
    else if (up > BELT && b.x > skullX - 7) chest.push(b);
    else if (luma(b.c) > 88 && r < 1.7 * g && up > 18) bones.push(b);
    else if (up > BELT - 10 && r > 90 && r > 2.2 * g && b.x < left + (right - left) * 0.4) red.push(b);
    else horse.push(b);
  }
  for (const b of [...bones, ...shield.filter((q) => ground - q.y < BACK)]) horse.push({ ...b, c: HIDDEN });
  // an eye to each side of their middle, when the drawing shows two
  const mid = red.reduce((n, b) => n + b.x, 0) / (red.length || 1);
  const eyes = [red.filter((b) => b.x < mid), red.filter((b) => b.x >= mid)]
    .filter((l) => l.length > 0)
    .map((l) => ({ x: Math.round(l.reduce((n, b) => n + b.x, 0) / l.length), y: Math.round(l.reduce((n, b) => n + b.y, 0) / l.length) }));
  // the line through the blade
  const [mx, my] = [sword.reduce((n, b) => n + b.x, 0) / (sword.length || 1), sword.reduce((n, b) => n + b.y, 0) / (sword.length || 1)];
  const sum = (v: (x: number, y: number) => number) => sword.reduce((n, b) => n + v(b.x - mx, b.y - my), 0);
  const slope = 0.5 * Math.atan2(2 * sum((x, y) => x * y), sum((x, y) => x * x - y * y));
  const piece = (part: readonly BodyPixel[]) => cutOut(part, p.ramp);
  const parts = {
    horse: [...horse, ...red], rider: [...skull, ...chest, ...shield, ...sword, ...bones], eyes, slope,
    skull: piece(skull), chest: piece(chest), shield: piece(shield), sword: piece(sword),
  };
  known.set(p, parts);
  return parts;
}

export const unhorse: FxEffect<DefeatParams> = {
  name: 'unhorse',
  durationMs: () => DEFEAT_MS,
  draw(buf: PixelTarget, t: number, p: DefeatParams) {
    if (t < 0 || t >= DEFEAT_MS) return;
    if (t < DEFEAT_HOLD_MS) {
      for (const b of p.body.pixels) buf.put(b.x, b.y, b.c);
      return;
    }
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const { top, bottom: ground } = p.body;
    const high = ground - top;
    const s = sortOut(p);
    const onStage = insideBounds(p.bounds);
    const air = masked(buf, (x, y) => y <= ground && onStage(x, y));
    /** when the smoke has eaten its way up to this pixel */
    const goes = (x: number, y: number) => lerp(FLASH_END_MS, p.bodyMs - 90, clamp01((ground - y) / (high * 0.86) + 0.22 * (noise2(x * 0.2, y * 0.2, seed) - 0.5)));

    // smoke: clouds start where the horse has just gone, climb, trail a tail and are torn to holes; together they are one dark mass
    const smoke = new Map<number, number>();
    const KEY = 4096;
    for (let i = 0; i < 40; i++) {
      const b = s.horse[Math.floor(rand01(seed, 71, i) * s.horse.length)];
      const born = goes(b.x, b.y) - 14;
      const life = Math.min(randRange(90, 145, seed, 72, i), p.bodyMs - born); // gone before the next enemy comes
      const age = t - born;
      if (age < 0 || age >= life) continue;
      const u = age / life;
      const sway = 3 * Math.sin(age * 0.022 + b.y * 0.25);
      const x = b.x + p.dir * 0.045 * age + sway;
      const y = b.y - randRange(0.05, 0.1, seed, 73, i) * age;
      const r = lerp(2.5, randRange(4.5, 7, seed, 74, i), outCubic(u));
      const puff = (cx: number, cy: number, size: number) =>
        disc({ put: (px, py) => void smoke.set((py + 512) * KEY + px + 512, Math.max(u, smoke.get((py + 512) * KEY + px + 512) ?? 0)) }, cx, cy, size, (_d, px, py) =>
          noise2(px * 0.24, py * 0.17 + t * 0.012, seed + 5) < 0.1 + 0.85 * u ? 0 : 1);
      puff(x, y, r);
      puff(x - sway * 0.8, y + r * 1.3, r * 0.6);
      puff(x - sway * 1.3, y + r * 2.1, r * 0.35);
    }
    for (const [k, u] of smoke) {
      const [px, py] = [(k % KEY) - 512, Math.floor(k / KEY) - 512];
      const above = smoke.has(k - KEY);
      const curl = noise2(px * 0.3, py * 0.3 + t * 0.01, seed + 9);
      air.put(px, py, at(SMOKE, !above ? (u > 0.6 ? L.dim : L.body) : curl > 0.62 ? L.dim : curl > 0.35 ? L.dark : L.shadow));
    }
    // the horse: burnt black, its edge grey where the smoke eats it
    for (const b of s.horse) {
      const left = goes(b.x, b.y) - t;
      if (left <= 0) continue;
      const [r, g, bl] = unpack(b.c);
      const light = (0.3 * r + 0.59 * g + 0.11 * bl) / 255;
      buf.put(b.x, b.y, left < 7 ? at(SMOKE, L.bright) : left < 16 ? at(SMOKE, L.dim) : t < FLASH_END_MS ? b.c : at(SMOKE, light > 0.3 ? L.body : light > 0.17 ? L.dim : light > 0.08 ? L.dark : L.shadow));
    }
    // the eye: it flares up, stays when the head is gone, sinks into one point
    if (t < EYES_MS) {
      for (const e of s.eyes) {
        const y = Math.round(e.y - 5 * seg(t, 190, EYES_MS));
        const x = Math.round(e.x + p.dir * 4 * seg(t, 190, EYES_MS));
        const end = seg(t, 262, EYES_MS);
        if (end < 0.45) for (const [dx, dy] of [[-1, 0], [2, 0], [-1, 1], [2, 1], [0, -1], [1, -1], [0, 2], [1, 2]]) air.put(x + dx, y + dy, at(RAMPS.blood, L.dim));
        for (const [dx, dy] of end < 0.75 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 1]]) air.put(x + dx, y + dy, at(RAMPS.blood, end < 0.45 ? (dy ? L.bright : L.hot) : L.body));
      }
    }

    const iron = { ...palette(RAMPS.iron), b: at(RAMPS.earth, L.shadow), c: at(RAMPS.earth, L.dark), r: at(ramp, L.body) };
    if (t < FLASH_END_MS) {
      for (const b of s.rider) buf.put(b.x, b.y, (unpack(b.c)[1] < 60 ? b.c : at(RAMPS.bone, b.edge ? L.hot : L.white)));
      return;
    }
    const late = (i: number) => seg(t, 380 + 60 * rand01(seed, 75, i), 620);
    /** a piece on its way down: it gathers speed, hops once, lies still */
    const drop = (i: number, q: Piece | null, o: { rest: number; far: number; turn: number; loose: number }) => {
      if (!q) return;
      const lands = o.loose + FALL_MS * Math.sqrt(clamp01((o.rest - q.y) / (high * 0.85)));
      const k = clamp01((t - o.loose) / Math.max(1, lands - o.loose));
      const hop = clamp01((t - lands) / 100);
      const slide = outCubic(clamp01((t - o.loose) / 330));
      turned(crumbling(air, late(i), seed + 20 + i), q.x + o.far * slide, q.y + (o.rest - q.y) * k * k - 5 * 4 * hop * (1 - hop), q, o.turn * Math.min(1, 0.7 * k + 0.3 * hop));
    };
    const arm = s.sword && fromRows(s.sword.x + 13, s.sword.y - 14, ARM, palette(RAMPS.bone));
    drop(0, s.chest, { rest: ground - 6, far: -4, turn: 0.5, loose: 62 });
    drop(1, arm, { rest: ground - 2, far: -9, turn: -2.9, loose: 50 });
    // half a turn and the slope of the blade: it ends flat on the ground
    drop(2, s.sword, { rest: ground - 3, far: -5, turn: Math.PI - s.slope, loose: 50 });
    // the shield comes down on its rim, then falls over flat
    const flat = 215;
    if (t < flat) drop(5, s.shield, { rest: ground - 10, far: 6, turn: 0.5, loose: FLASH_END_MS });
    else if (s.shield) {
      const lying = fromRows(s.shield.x + 6, ground - 3 - (t < flat + 20 ? 3 : 0), SHIELD_FLAT, iron);
      inked(crumbling(air, late(5), seed + 25), at(RAMPS.bone, L.shadow), (q) => turned(q, lying.x, lying.y, lying, t < flat + 20 ? 0.35 : 0));
    }
    // the skull last, and in front
    drop(6, s.skull, { rest: ground - 7, far: -6, turn: -0.45, loose: 70 });
  },
};
