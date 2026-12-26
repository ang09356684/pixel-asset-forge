/**
 * spellblade: a knight who fights with magic. While she lifts the sword, light gathers on it and runs from the guard to the point, runes come up
 * beside it and a longer blade of light grows over the steel; the stroke leaves a broad sheet of magic with runes in it; and three great swords of
 * light, made like her own, appear around the enemy and drive into him one after the other.
 *
 *  - spellCharge (cut): from the first drawing of the attack on (`cutLeadMs`): the sword, then the stroke. The first of the three swords is already
 *    there before the hit.
 *  - spellSwords (blow): the three of them, `onBody`; `lingers`, so on the blow that fells him they come faster, all three.
 *
 * Alpha is on or off here, so a blade of light is not see-through: a white core, blue around it, a dark blue rim. At the end each sword comes apart from the
 * wound up to the pommel, into specks and a rune that rise. Runes: no digit, no letter, no sign of arithmetic.
 */
import { masked, type PixelTarget } from '../../buffer';
import { at, fitRamp, L, RAMPS, type Packed, type Ramp } from '../../color';
import { clamp, clamp01, inCubic, inQuad, lerp, outCubic, outQuad, seg, smoothstep } from '../../ease';
import { arcBand, capsule, disc, dither } from '../../raster';
import { noise2, randRange } from '../../rng';
import type { FxEffect, Point, Struck } from '../../types';
import { HURT_KNOCKBACK_STEPS } from '../../../layout';
import { crumbling, glyph, inked, burst } from '../enemy/brush';
import type { CutParams } from '../enemy/meleeCuts';
import type { BlowParams } from '../enemy/meleeHits';

// ─── her sword in the drawings ───
/** ms from the first drawing to the hit */
export const CHARGE_LEAD_MS = 360;
/** From when each drawing is shown, and where the sword is in it (cells of the attack drawing): guard, point. Measured, spellSwords.test.ts looks at the drawings. */
export const SWORD_AT: readonly { ms: number; guard: readonly [number, number]; tip: readonly [number, number] }[] = [
  { ms: 0, guard: [38.4, 72], tip: [18.3, 92.3] },
  { ms: 40, guard: [33.4, 69], tip: [6.4, 77.2] },
  { ms: 90, guard: [28.4, 57.2], tip: [1.6, 43.3] },
  { ms: 140, guard: [27.6, 47], tip: [9, 22.9] },
  { ms: 190, guard: [28.9, 38.2], tip: [10.3, 17.6] },
  { ms: 320, guard: [38.6, 28.6], tip: [51, 1.3] },
  { ms: 360, guard: [81.5, 52.5], tip: [109, 52.5] },
  { ms: 400, guard: [76.6, 67.6], tip: [100.5, 84.5] },
];
const HIT_TIP = SWORD_AT[6].tip;
/** the drawing with the sword over her head: the stroke begins there */
const OVER_HEAD = 5;

// ─── runes ───
const RUNES: readonly (readonly string[])[] = [
  ['...#...', '..#.#..', '.#...#.', '#..#..#', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.'],
  ['#..#..#', '#..#..#', '.#.#.#.', '..###..', '...#...', '..#.#..', '.#...#.', '..#.#..', '...#...'],
  ['...#...', '..#.#..', '.#...#.', '#..#..#', '..#.#..', '.#...#.', '#..#..#', '...#...', '...#...'],
];
/** They go out from the bright to the dark, whole: half a rune looks like a digit. `gone` 0..1 */
function rune(target: PixelTarget, i: number, x: number, y: number, ramp: Ramp, level: number, rim: Packed, gone = 0): void {
  if (gone >= 1) return;
  inked(target, rim, (b) => glyph(b, Math.round(x), Math.round(y), RUNES[i % RUNES.length], { '#': at(ramp, Math.max(L.body, Math.round(level - gone * 3))) }));
}

// ─── a great sword of light ───
/** cells from the point back to the pommel */
const LONG = { taper: 8, blade: 30, guard: 33, grip: 39, all: 43 };
const HALF = 3.1;
interface Blade {
  /** where the point is, and which way it points (unit vector) */
  tip: Point;
  d: Point;
  k: number;
  /** cells from the point that are inside him */
  deep: number;
  /** cells from the point that have come apart, a ragged end; 0 = whole */
  apart: number;
  /** 0..1 of it that is there, from the pommel on */
  made: number;
  /** highest level: before a hit nothing is white */
  top: number;
  /** all of it lit up */
  flash: boolean;
}
function drawBlade(target: PixelTarget, { tip, d, k, deep, apart, made, top, flash }: Blade, ramp: Ramp): void {
  const gold = RAMPS.holy;
  const all = LONG.all * k;
  const [ex, ey] = [tip.x - d.x * all, tip.y - d.y * all];
  const wide = 8 * k;
  const c = (r: Ramp, l: number) => at(r, Math.min(top, flash ? Math.max(l, L.hot) : l));
  inked(target, at(ramp, L.shadow), (b) => {
    for (let y = Math.floor(Math.min(tip.y, ey) - wide); y <= Math.max(tip.y, ey) + wide; y++) {
      for (let x = Math.floor(Math.min(tip.x, ex) - wide); x <= Math.max(tip.x, ex) + wide; x++) {
        const [px, py] = [tip.x - x - 0.5, tip.y - y - 0.5];
        const s = (px * d.x + py * d.y) / k;
        const across = (px * d.y - py * d.x) / k;
        const w = Math.abs(across);
        if (s < deep / k || s > LONG.all || s < LONG.all * (1 - made)) continue;
        const left = apart > 0 ? s - apart - 5 * noise2(across * 0.9, apart * 0.4, 5) : Infinity;
        if (left < 0) continue;
        // where it comes apart it glows
        const put = (r: Ramp, l: number) => b.put(x, y, left < 2.5 ? c(ramp, L.white) : c(r, l));
        if (s < LONG.blade) {
          const half = HALF * Math.min(1, s / LONG.taper) ** 0.8;
          if (w > half) continue;
          // light: a white core that thins out towards the guard, blue round it, a dark blue rim
          const core = lerp(1.5, 0.8, s / LONG.blade);
          put(ramp, w < core || s < 2 ? L.white : w > half - 1 / k ? L.dim : w < core + 0.8 ? L.hot : L.body);
        } else if (s < LONG.guard) {
          if (w <= 7.2 - Math.abs(s - 31.5) * 0.5) put(gold, w > 5 ? L.hot : s < 31.5 ? L.bright : L.body);
        } else if (s < LONG.grip) {
          if (w <= 1.3) put(ramp, Math.floor(s) % 2 ? L.dim : L.body);
        } else if (w <= 2 - Math.abs(s - 41) * 0.35) put(gold, L.bright);
      }
    }
  });
}

/** The three, ms from the hit: when it begins to appear, when it drives in, when it breaks; where it goes in (cells from the middle of him: x forwards; part of his height), how far it leans at most (degrees, > 0 = it comes from behind him) its size and how far it stands off before it drives in. */
interface Stab {
  from: number;
  in: number;
  out: number;
  x: number;
  high: number;
  lean: number;
  size: number;
  off: number;
}
const STABS: readonly Stab[] = [
  // the shoulder behind, the belly in front, the chest from above
  { from: -210, in: 0, out: 335, x: 5, high: 0.66, lean: 44, size: 1, off: 14 },
  { from: 5, in: 125, out: 352, x: -6, high: 0.34, lean: -50, size: 1, off: 5 },
  { from: 110, in: 245, out: 370, x: -1, high: 0.46, lean: 3, size: 1.1, off: 14 },
];
const FORM_MS = 90;
const PLUNGE_MS = 45;
const BREAK_MS = 230;
export const SWORDS_MS = 600;
/** how deep it goes */
const DEEP = 12;

/** coming apart: how many cells of it are gone, and when that has come to a place on it (u 0..1) */
const goes = (u: number): number => (u <= 0 ? 0 : lerp(DEEP - 4, LONG.all + 1, clamp01(u / 0.55)));
const came = (along: number): number => (0.55 * (along - DEEP + 4)) / (LONG.all + 5 - DEEP);

const pushAt = (t: number): number => (t < 0 ? 0 : [...HURT_KNOCKBACK_STEPS].reverse().find(([from]) => t >= from)?.[1] ?? 0);

interface Place {
  /** where her own point lands, and where he is */
  hit: Point;
  f: 1 | -1;
  body?: Struck;
  groundY?: number;
  ramp: Ramp;
  seed: number;
}
/** from the point of her sword at the hit back to her face, less half the guard of the sword that comes over it */
const FACE_GAP = 40;
/** Against a large enemy she is drawn smaller, and the effect layer begins below the top of the stage (`top` < 0): what is higher is not drawn, so that is the top. */
const below = (body?: Struck): Struck | undefined => body && { ...body, top: Math.max(0, body.top) };
/** in the stage: what is above it is written on; `over`: so many cells more */
const onStage = (target: PixelTarget, body?: Struck, over = 0): PixelTarget => (body ? masked(target, (x, y) => x > 0 && y >= Math.ceil(body.top) - over) : target);

/** loose specks end before the sides of the stage: a row of them along the edge looks cut off */
const off = (x: number, body?: Struck): boolean => !!body && (x < 3 || x > body.edge - 4);

/** where a sword goes in, which way it points and how large it is; `away`: how far it stands off, all of it on the stage: it leans as far as there is room behind him or before her face, and stands off as far as there is room above */
function aim(s: Stab, { hit, f, body, groundY }: Place, push: number): { into: Point; d: Point; k: number; away: number } {
  const tall = body?.tall ?? 72;
  const ground = groundY ?? hit.y + tall * 0.6;
  const size = clamp(tall / 74, 0.9, 1.3);
  const k = size * s.size;
  const into = { x: (body?.x ?? hit.x + 0.5) + f * (s.x * size + push), y: ground - tall * s.high };
  // cells to the side it leans to: behind him the stage ends, before him is her face
  const side = s.lean > 0 ? (body ? Math.abs(body.edge - into.x) - 5 : Infinity) : f * (into.x - hit.x) + FACE_GAP;
  const room = Math.asin(clamp(side / ((LONG.all + s.off) * k), 0, 1));
  const a = Math.sign(s.lean) * Math.min((Math.abs(s.lean) * Math.PI) / 180, room);
  const d = { x: -f * Math.sin(a), y: Math.cos(a) };
  // a tall one leaves little room above: it goes in lower, so that the pommel is on the stage before it drives in
  if (body) into.y = Math.max(into.y, body.top + 2 + (LONG.all + 4) * k * d.y);
  return { into, d, k, away: body ? clamp((into.y - body.top - 2) / d.y / k - LONG.all, 2, s.off) : s.off };
}
/** for the test that they go into him, whoever he is */
export const goIn = (p: Pick<BlowParams, 'at' | 'body' | 'groundY'>): Point[] => STABS.map((s) => aim(s, { hit: p.at, f: 1, body: below(p.body?.()), groundY: p.groundY, ramp: RAMPS.mana, seed: 1 }, 0).into);

/** the three at `t` ms from the hit; `push`: cells he has been thrown back */
function drawSwords(target: PixelTarget, t: number, p: Place, push: number): void {
  const { ramp, seed, body } = p;
  const stage = onStage(target, body);
  STABS.forEach((s, i) => {
    if (t < s.from || t >= s.out + BREAK_MS) return;
    const { into, d, k, away } = aim(s, p, push);
    const made = outQuad(seg(t, s.from, s.from + FORM_MS));
    const gone = inCubic(seg(t, s.in - PLUNGE_MS, s.in));
    const still = lerp(away, -DEEP, gone) * k;
    const tip = { x: into.x - d.x * still, y: into.y - d.y * still };
    const u = seg(t, s.out, s.out + BREAK_MS);
    const since = t - s.in;
    if (since < 0 || u < 1) {
      drawBlade(stage, { tip, d, k, deep: Math.max(0, -still), apart: goes(u), made, top: t < 0 ? L.bright : L.white, flash: since >= 0 && since < 34 }, ramp);
    }
    if (since >= 0 && u < 0.5) {
      // where it goes in: a flash, and the wound glows as long as the sword is in it
      if (since < 75) {
        const q = seg(since, 0, 75);
        const spikes = Array.from({ length: 7 }, (_, n) => ({ a: Math.atan2(-d.y, -d.x) + (n - 3) * 0.6 + randRange(-0.15, 0.15, seed, i, n), r: (n % 2 ? 13 : 8) * k * (1 - 0.55 * q) }));
        burst(stage, into.x, into.y, spikes, 3 * k * (1 - q * 0.6), (v) => at(ramp, since < 34 ? (v < 0.75 ? L.white : L.hot) : v < 0.4 ? L.white : v < 0.75 ? L.hot : L.bright));
      } else {
        const wide = 4.2 * k * (1 - u * 2);
        capsule(stage, into.x - d.y * wide, into.y + d.x * wide, into.x + d.y * wide, into.y - d.x * wide, (v) => 1.7 * Math.sin(Math.PI * clamp(v, 0.12, 0.88)), (v) => at(ramp, Math.abs(v - 0.5) < 0.24 ? L.white : L.hot));
      }
    }
    // it comes apart from the wound up to the pommel, and what it was goes up: specks of light and a rune
    if (u > 0) {
      for (let n = 0; n < 48; n++) {
        const along = lerp(DEEP, LONG.all, (n + 0.5) / 48);
        const v = (u - came(along)) / randRange(0.36, 0.62, seed, i, n, 2);
        if (v <= 0 || v >= 1) continue;
        const wide = along < LONG.blade ? HALF : along < LONG.guard ? 7 : 1.5;
        const side = randRange(-wide, wide, seed, i, n, 3) * k;
        const x = tip.x - d.x * along * k + d.y * side + Math.sin(v * 5 + n) * 2 * v + randRange(-9, 9, seed, i, n, 5) * v;
        const y = tip.y - d.y * along * k - d.x * side - randRange(8, 28, seed, i, n, 4) * v;
        if (off(x, body) || (body && y < body.top + 3)) continue;
        const c = n % 3 ? ramp : RAMPS.holy;
        speck(stage, x, y, at(c, v < 0.3 ? L.white : v < 0.6 ? L.hot : L.bright), v < 0.7);
        // a short tail: it rises
        if (v > 0.15 && v < 0.8 && n % 2) for (let q = 2; q < 5; q++) stage.put(Math.floor(x), Math.floor(y) + q, at(c, q < 3 ? L.bright : L.body));
      }
      const along = lerp(DEEP, LONG.all, 0.45);
      const v = (u - came(along)) / 0.68;
      if (v > 0 && v < 1) {
        const y = tip.y - d.y * along * k - 22 * outQuad(v);
        rune(stage, i + seed, tip.x - d.x * (along + 8 * v) * k, body ? Math.max(y, body.top + 7) : y, i === 1 ? ramp : RAMPS.holy, v < 0.35 ? L.white : L.hot, at(ramp, L.dim), seg(v, 0.6, 1));
      }
    }
  });
}

/** a speck: two by two cells, or one */
function speck(target: PixelTarget, x: number, y: number, c: Packed, big: boolean): void {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  target.put(ix, iy, c);
  if (!big) return;
  target.put(ix + 1, iy, c);
  target.put(ix, iy + 1, c);
  target.put(ix + 1, iy + 1, c);
}

// ─── the sword in her hand ───
interface Held {
  /** which drawing */
  frame: number;
  guard: Point;
  tip: Point;
  /** unit vector guard → point, and the side of the blade that is away from her */
  d: Point;
  n: Point;
  long: number;
}
/** where the sword is in the drawing that is on the screen `t` ms after the first (layer px, continuous) */
function heldAt(t: number, p: CutParams, f: 1 | -1): Held {
  const { frame, behind: back } = p.drawn?.(t) ?? { frame: SWORD_AT.filter((s) => t >= s.ms).length - 1, behind: 0 };
  const now = SWORD_AT[clamp(frame, 0, SWORD_AT.length - 1)];
  const q = ([x, y]: readonly [number, number]): Point => ({ x: p.hit.x + 0.5 + f * (x - HIT_TIP[0] - back), y: p.hit.y + 0.5 + y - HIT_TIP[1] });
  const [guard, tip] = [q(now.guard), q(now.tip)];
  const long = Math.hypot(tip.x - guard.x, tip.y - guard.y);
  const d = { x: (tip.x - guard.x) / long, y: (tip.y - guard.y) / long };
  // the side towards the sky, and behind her when it stands upright
  const up = d.x > 0 ? 1 : -1;
  return { frame, guard, tip, d, n: { x: d.y * up, y: -d.x * up }, long };
}

/** how many cells above the stage the light goes along with the steel: on a phone the number of TARGET begins there (8 px) */
const OVER = 3;
const RUN_MS = 100;
const RUNE_FROM = [90, 135, 180] as const;
/** as long as the drawing with the sword over her head */
const STROKE_MS = 40;
const HOLD_MS = 80;
const HELD_AFTER = 130;
const STROKE_GONE = 250;
export const CHARGE_MS = CHARGE_LEAD_MS + 275;

function drawHeld(target: PixelTarget, t: number, h: Held, ramp: Ramp, seed: number, over: PixelTarget, top = -Infinity): void {
  const after = t - CHARGE_LEAD_MS;
  const fade = seg(after, 40, HELD_AFTER);
  const { guard, tip, d, n, long } = h;
  const on = (s: number, w = 0): Point => ({ x: guard.x + d.x * s + n.x * w, y: guard.y + d.y * s + n.y * w });
  const run = outQuad(seg(t, 0, RUN_MS));
  const grown = outCubic(seg(t, 70, 210)) * (1 - fade);
  // its point ends on the stage: on a narrow phone she lifts it close to the edge behind her, on any close to the top
  const room = Math.min(d.x < 0 ? (3 - guard.x) / d.x : Infinity, d.y < 0 ? (top + 2 - guard.y) / d.y : Infinity);
  const reach = tip.y < top ? Math.min(long + 1.5, (top - OVER - guard.y) / d.y) : Math.min(long + 10 * grown, Math.max(long - 2, room));
  // the blade of light, round the steel: firm edges like the swords it calls, a long point
  if (grown > 0.05) {
    const out = fade > 0 ? crumbling(target, fade, seed) : tip.y < top ? over : target;
    const [a, b] = [on(4), on(reach)];
    inked(out, at(ramp, L.dark), (q) =>
      capsule(q, a.x, a.y, b.x, b.y, (u) => 4.2 * grown * Math.min(1, (1 - u) * 2.6) ** 0.8, (u, v) => {
        if (v > 0.7) return at(ramp, after < 0 ? L.bright : L.hot);
        return at(ramp, noise2(u * 10 - t / 55, v * 2, seed) > 0.62 ? L.bright : v > 0.4 ? L.dim : L.body);
      }));
  }
  // the light that runs up the steel
  const [a, b] = [on(1), on(long * run)];
  capsule(over, a.x, a.y, b.x, b.y, (u) => (u > 0.9 ? 1 : 1.25), (_u, v) => (fade > 0.5 ? 0 : at(ramp, v < 0.7 ? (after < 0 ? L.bright : L.white) : after < 0 ? L.body : L.bright)));
  if (run < 1) disc(over, b.x, b.y, 2.6, (v) => at(ramp, v < 0.6 ? L.white : L.bright));
  // runes beside it
  if (after < 0) {
    RUNE_FROM.forEach((from, i) => {
      if (t < from || t >= CHARGE_LEAD_MS - 40) return;
      const q = on(long * (0.12 + 0.42 * i), 11 + Math.sin(t / 60 + i * 2));
      // cut by the top of the stage it would be half a rune: it keeps below, and one that has no room is left out
      if (q.y < top + 2) return;
      rune(target, i + seed, q.x, Math.max(q.y, top + 7), i === 1 ? RAMPS.holy : ramp, t - from < 30 ? L.white : L.bright, at(ramp, L.dim));
    });
  }
}

/** specks that fly in from around her and settle on the blade, wherever it is by then */
function drawMotes(target: PixelTarget, t: number, h: Held, ramp: Ramp, seed: number, body?: Struck, groundY = Infinity): void {
  for (let i = 0; i < 34; i++) {
    const born = -80 + (i / 34) * 310;
    const u = (t - born) / 130;
    if (u < 0 || u >= 1) continue;
    const s = randRange(0.1, 1, seed, i, 11) * h.long;
    const side = randRange(-0.7, 1, seed, i, 12);
    const far = randRange(14, 28, seed, i, 13) * (1 - inQuad(u));
    // from the side away from her, and from beyond the point
    const dir = { x: h.n.x * side + h.d.x * (1 - Math.abs(side)), y: h.n.y * side + h.d.y * (1 - Math.abs(side)) };
    const q = { x: h.guard.x + h.d.x * s + dir.x * far, y: h.guard.y + h.d.y * s + dir.y * far };
    if (off(q.x, body) || off(q.x + dir.x * 5, body) || Math.max(q.y, q.y + dir.y * 5) > groundY || (body && Math.min(q.y, q.y + dir.y * 5) < body.top + 3)) continue;
    const c = i % 3 === 0 ? RAMPS.holy : ramp;
    for (let k = 3; k > 0; k--) target.put(Math.floor(q.x + dir.x * k * 1.6), Math.floor(q.y + dir.y * k * 1.6), at(c, k > 1 ? L.dim : L.body));
    speck(target, q.x, q.y, at(c, L.bright), true);
    if (i % 4 === 1) speck(target, q.x + 1, q.y - 1, at(c, L.bright), true);
  }
}

/** the stroke: from over her head down through him */
const FROM = -2.0;
/** where the sword is when it begins */
const OVERHEAD = -1.2;
const TO = 0.72;
function drawStroke(target: PixelTarget, after: number, p: CutParams, f: 1 | -1, ramp: Ramp, seed: number, top?: number): void {
  const t = after + STROKE_MS;
  if (t < 0) return;
  // the point of the sword at the hit, and on through him in the next drawing
  const at0 = after < 0 ? lerp(OVERHEAD, 0, outQuad(t / STROKE_MS)) : lerp(0, TO, outCubic(seg(after, 0, 45)));
  const tail = lerp(FROM, TO, 0.94 * smoothstep(seg(after, HOLD_MS, STROKE_GONE)));
  const span = at0 - tail;
  const R = p.radius + 5 * outCubic(seg(after, 0, 60));
  const ang = (a: number) => (f > 0 ? a : Math.PI - a);
  const hot = after < 0 ? 2 : after < 60 ? 0 : after < 130 ? 1 : 2;
  const gone = seg(after, HOLD_MS + 10, STROKE_GONE);
  const [cx, cy] = [p.centre.x + 0.5, p.centre.y + 0.5];
  // flatter where the stage ends above her
  const sy = top === undefined ? 1 : Math.min(1, (cy - top - 2) / (p.radius + 5));
  if (span > 0.05 && gone < 1) {
    const eaten = crumbling(target, gone, seed);
    const band = (radius: number, wide: number, level: (q: number, v: number, x: number, y: number) => number) =>
      inked(eaten, at(ramp, L.shadow), (b) =>
        arcBand(b, {
          cx, cy, radius, sy, from: ang(tail), span: f * span,
          width: (v) => wide * Math.sin(Math.PI * clamp01(0.03 + 0.9 * v ** 1.25)) ** 0.75,
          paint: (q, v, x, y) => {
            const l = level(q, v, x, y);
            return l < 0 ? 0 : at(ramp, Math.max(L.dark, l - hot));
          },
        }));
    // the sheet, in layers, brushed along the stroke
    band(R, 19 * (after < 0 ? clamp(span / 1.9, 0.3, 1) : 1), (q, v, x, y) => {
      const grain = noise2(v * 5, q * 9, seed + 3) - 0.5;
      const z = q + grain * 0.28;
      if (z < 0.16) return L.white;
      if (z < 0.36) return L.hot;
      if (z < 0.56) return L.bright;
      if (z < 0.78) return L.body;
      return dither(x, y, 1.7 - q) ? L.dim : -1;
    });
  }
  // runes stay where the stroke went by
  [-1.45, -0.8, -0.15].forEach((a, i) => {
    if (at0 < a + 0.12) return;
    const u = seg(after, 185 + i * 15, 250 + i * 12);
    if (u >= 1) return;
    const r = R - 8 + 3 * outQuad(seg(after, 60, 270));
    const [x, y] = [cx + Math.cos(ang(a)) * r, cy + Math.sin(ang(a)) * r * sy];
    rune(target, i + seed, x, y, RAMPS.holy, after < 0 ? L.bright : after < 150 ? L.white : L.hot, at(ramp, L.dim), u);
  });
}

export const spellCharge: FxEffect<CutParams> = {
  name: 'spell-charge',
  durationMs: () => CHARGE_MS,
  draw(target, t, p) {
    if (t < 0 || t >= CHARGE_MS) return;
    const f = p.hit.x < p.centre.x ? -1 : 1;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const body = below(p.body?.());
    const after = t - CHARGE_LEAD_MS;
    const stage = onStage(target, body);
    if (after < 0 && body) drawSwords(target, after, { hit: p.hit, f, body, groundY: p.groundY, ramp, seed }, 0);
    const h = heldAt(t, p, f);
    if (after >= 0 || h.frame >= OVER_HEAD) drawStroke(stage, after, p, f, ramp, seed, body?.top);
    if (after < HELD_AFTER) {
      // over her head the steel is drawn above the stage: the light on it goes along
      drawHeld(stage, t, h, ramp, seed, onStage(target, body, OVER), body?.top);
      drawMotes(stage, t, h, ramp, seed, body, p.groundY);
    }
  },
};

/** ms after the fall until which nothing is hurried, and at which all of it is over */
const GONE_MS = 272;
/** the clock of the swords: on the blow that fells him it runs faster from the fall on, so that all three still land and are gone before the next one comes */
function clock(t: number, fell: number | null | undefined): number {
  if (fell === null || fell === undefined || t < fell) return t;
  const from = Math.max(0, fell);
  return t < from ? t : from + (t - from) * Math.max(1, (SWORDS_MS - from) / Math.max(1, fell + GONE_MS - from));
}

export const spellSwords: FxEffect<BlowParams> = {
  name: 'spell-swords',
  durationMs: () => SWORDS_MS,
  draw(target, ms, p) {
    if (ms < 0 || ms >= SWORDS_MS) return;
    const t = clock(ms, p.fell?.());
    if (t >= SWORDS_MS) return;
    const f = p.forward ?? 1;
    const body = below(p.body?.());
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    if (ms < 34) burst(onStage(target, body), p.at.x + 0.5, p.at.y + 0.5, [-2.6, -1.7, -0.5, 0.4, 1.3, 2.7].map((a, i) => ({ a: f > 0 ? a : Math.PI - a, r: i % 2 ? 9 : 13 })), 3.5, (v) => at(ramp, v < 0.7 ? L.white : L.hot));
    drawSwords(target, t, { hit: p.at, f, body, groundY: p.groundY, ramp, seed }, pushAt(ms) * (body?.cell ?? 1));
  },
};
