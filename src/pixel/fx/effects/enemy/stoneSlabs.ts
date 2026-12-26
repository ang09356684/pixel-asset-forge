/**
 * rock_troll: he is built of stones, and so is his punch.
 *
 * - slabRow, the way of his fist: dead straight down from his brow into the target, a row of stone slabs, each bigger and paler than
 *   the one before. No arc and no edge. The row ends above the fist, so that the fist itself is what strikes. Gone 70 ms after the hit.
 * - slabBreak, the hit: a white flash, a drop that hangs from the knuckles, then a round slab before the belly, struck on its upper edge.
 *   Uneven cracks run out from that side and it breaks into four pieces of different size; they topple outwards and fall to the ground,
 *   which stays whole.
 *
 * Measured on the attack drawings: against a player at three quarters the front of the fist is as high as the chin, so the slab hangs below
 * the fist (ROUND.down): higher up it covers the face.
 */
import { masked, type PixelTarget } from '../../buffer';
import { at, fitRamp, L, RAMPS, type Packed, type Ramp } from '../../color';
import { TAU, clamp01, lerp, outCubic, seg } from '../../ease';
import { capsule, disc } from '../../raster';
import { noise2, randRange } from '../../rng';
import type { FxEffect, Point } from '../../types';
import { slashPoint, SLASH_CONTACT_MS, SLASH_SWEEP_MS } from '../slash';
import { crumbling, dustPuff, glyph, inked, palette, STONES } from './brush';
import type { CutParams } from './meleeCuts';
import type { BlowParams } from './meleeHits';

/** white flash of the hit: two frames at 60 fps */
const HERO_MS = 30;
/** the row stands until here, then it breaks up at once: 70 ms after the hit only the round slab is left to look at */
const HELD = SLASH_CONTACT_MS + 14;

/**
 * The slabs, furthest from the fist first (glyphs: '0'–'6' levels of the ramp, 'a'–'g' levels of moss, '|' the crack it breaks along).
 * Lit from the upper left, corners knocked off; the further back, the darker: the first is hardly lighter than his shadows.
 */
const ROW: readonly (readonly string[])[] = [
  ['...2|2..', '222|2221', '222|1111', '.11|1111', '.1|111..'],
  ['..3333|......', '333333|3332..', '3333332|22222', '2222222|22222', '222222|22221.', '...111|111...'],
  ['.......|.44444..', '..d4444|44444443', 'dcd44444|4444333', '3d333344|3333333', '33333333|3333332', '..333332|2222222', '....2222|222222.', '......22|22.....'],
  ['...5555555|.......', '.555555555|5554...', '5555555555|5555544', '555555555|55554443', '44444444|444443333', '34444444|433333333', '33333333|333333322', '.3333333|3333322cb', '..333322|2222222b.', '....2222|2222.....'],
];
/** the tip is the front of the knuckles; the middle of the fist lies this far behind and above it */
const FIST = { back: 6, up: 5 };
/** the row runs this far in front of the fist's own way, and ends this far above the middle of the fist: fist and forearm stay in sight */
const AHEAD = 4;
const CLEAR = 14;
const GAP = 2;
const FALL_MS = 47;
/** each slab lets go this much later than the one above it */
const NEXT_MS = 3;
const ROW_MS = HELD + NEXT_MS * (ROW.length - 1) + FALL_MS;

/** A glyph with a crack, turned about its middle; `part` −1 / 1: only what is left / right of the crack. */
function slab(target: PixelTarget, c: Point, rows: readonly string[], colours: Readonly<Record<string, Packed>>, mirrored: boolean, turn = 0, part = 0): void {
  const [w, h] = [rows[0].length, rows.length];
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const [cx, cy] = [Math.round(c.x), Math.round(c.y)];
  const R = Math.ceil(Math.hypot(w, h) / 2);
  for (let y = -R; y <= R; y++) {
    for (let x = -R; x <= R; x++) {
      const [px, py] = [x + 0.5, y + 0.5];
      const u = cos * px + sin * py;
      const i = Math.floor((mirrored ? -u : u) + w / 2);
      const j = Math.floor(-sin * px + cos * py + h / 2);
      const ch = rows[j]?.[i] ?? '.';
      if (ch === '.' || (part && (ch === '|' || i < rows[j].indexOf('|') !== part < 0))) continue;
      target.put(cx + x, cy + y, colours[ch]);
    }
  }
}

export const slabRow: FxEffect<CutParams> = {
  name: 'slab-row',
  durationMs: () => ROW_MS,
  draw(target: PixelTarget, t: number, p: CutParams) {
    if (t < 0 || t >= ROW_MS) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const top = slashPoint(p, p.from, p.radius);
    const side = p.hit.x < top.x ? 1 : -1;
    const a = { x: top.x + side * (FIST.back - AHEAD), y: top.y - FIST.up };
    const b = { x: p.hit.x + 0.5 + side * (FIST.back - AHEAD), y: p.hit.y + 0.5 - FIST.up };
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len];
    // from the last one back, with air between them
    const spots: number[] = [];
    let s = len - CLEAR;
    for (let i = ROW.length - 1; i >= 0; i--) {
      const half = ROW[i].length / 2;
      spots[i] = s - half;
      s -= 2 * half + GAP;
    }
    // a weight that gathers speed
    const end = spots[ROW.length - 1];
    const head = clamp01(t / SLASH_SWEEP_MS) ** 1.5 * end;
    const crack = { '|': at(ramp, L.shadow) };
    const plain = { ...palette(ramp, RAMPS.moss), ...crack };
    // only the slab at the fist flashes, and only around the hit
    const lit = { ...plain, '5': at(ramp, L.white) };
    // then the round slab of the hit takes over: the whole row goes one level darker
    const dull = { ...palette([ramp[0], ...ramp.slice(0, -1)], RAMPS.moss), ...crack };
    // grit runs along with the fist, behind the slabs; one crumb gets to the knuckles just as they hit
    for (let i = 0; i < 8; i++) {
      const v = i ? randRange(0.15, 0.7, seed, 81, i) : 1;
      const age = t - SLASH_SWEEP_MS * v ** (1 / 1.5);
      if (age < 0 || age >= randRange(45, 70, seed, 82, i)) continue;
      const o = i ? (i % 2 ? 1 : -1) * randRange(3, 9, seed, 83, i) * v : -side * (FIST.back - AHEAD);
      const x = a.x + ux * v * len + o + Math.sign(o) * 0.02 * age;
      const y = a.y + uy * v * len + (i ? 0 : FIST.up) + 0.0005 * age * age;
      for (const [dx, dy] of i % 3 ? [[0, 0], [1, 0]] : [[0, 0], [1, 0], [0, 1], [1, 1]]) target.put(Math.floor(x) + dx, Math.floor(y) + dy, at(ramp, dy ? L.dim : L.body));
    }
    ROW.forEach((rows, i) => {
      const last = i === ROW.length - 1;
      if (!last && head < spots[i]) return;
      const along = last ? head : spots[i];
      const c = { x: a.x + ux * along, y: a.y + uy * along };
      const age = t - HELD - NEXT_MS * i;
      if (age >= FALL_MS) return;
      const colours = t >= SLASH_CONTACT_MS + HERO_MS ? dull : last ? lit : plain;
      inked(crumbling(target, seg(age, FALL_MS * 0.55, FALL_MS), seed + i), at(ramp, L.shadow), (q) => {
        if (age <= 0) return slab(q, c, rows, colours, side < 0);
        // it breaks along its crack and the halves drop, thrown back towards the troll: a face that leans forward stays free
        const drop = 0.003 * age * age;
        slab(q, { x: c.x + side * 0.08 * age, y: c.y + drop }, rows, colours, side < 0, -side * age * 0.005, -1);
        slab(q, { x: c.x + side * (1 + 0.16 * age), y: c.y + drop * 0.8 }, rows, colours, side < 0, side * age * 0.007, 1);
      });
    });
  },
};

/** the round slab: its radius, and how far its middle lies past the knuckles and below them (sprite px) */
const ROUND = { r: 11.5, past: 5, down: 15 };
/** it stands for this long, cracking, before the four pieces part */
const PART_MS = 62;
const BREAK_MS = 400;
/** px/ms² */
const FALL_G = 0.00085;

/**
 * The point it breaks from, from its middle, for a fist coming from the right (sprite px): towards the fist, but not at the very edge,
 * where the pieces would come out as thin crescents.
 */
const STRUCK = { x: 2, y: -3.5 };
/** The cracks run out from there to the edge, one between every two pieces: their directions (y down) and how they jag. */
const CRACKS = [
  { a: -0.35, jag: 0.4 },
  { a: 0.98, jag: 2.1 },
  { a: 2.3, jag: 0.9 },
  { a: 3.45, jag: 3.3 },
] as const;
/** One more that stops half way. */
const SHORT = { a: 1.68, jag: 1.7, to: 9 } as const;
/** They need this long to get to the edge. */
const CRACKING_MS = 24;

/** The direction of a crack r px out: it zigzags about its own. */
const heading = (c: { a: number; jag: number }, r: number) => c.a + (1.3 * (Math.abs((((r + 2.6 * c.jag) / 5.2) % 2) - 1) * 2 - 1)) / Math.max(r, 2.6);
/** The piece a pixel of the slab belongs to: the one after the crack it comes next to, going round. */
function pieceAt(u: number, v: number): number {
  const [x, y] = [u - STRUCK.x, v - STRUCK.y];
  const past = CRACKS.map((c) => (((Math.atan2(y, x) - heading(c, Math.hypot(x, y))) % TAU) + TAU) % TAU);
  return past.indexOf(Math.min(...past));
}
/** Is it on a crack, when they have got `long` px far? */
function cracked(u: number, v: number, long: number): boolean {
  const [x, y] = [u - STRUCK.x, v - STRUCK.y];
  const r = Math.hypot(x, y);
  const on = (c: { a: number; jag: number }) => {
    const off = Math.atan2(y, x) - heading(c, r);
    return Math.cos(off) > 0 && Math.abs(r * Math.sin(off)) < 0.62;
  };
  return r < long && (CRACKS.some(on) || (r < SHORT.to && on(SHORT)));
}

/** The four pieces, each after its crack: right, bottom, left, top. to = 1 the target's side; how far out they get (px), px/ms and rad/ms. None is
 *  thrown up at a face, and the one behind the target stays whole on the stage (FREE_BEHIND, geometry.ts). */
const PIECES = [
  { to: -1, far: 9, rise: -0.015, spin: 0.0034 },
  { to: 1, far: 3, rise: -0.03, spin: 0.0022 },
  { to: 1, far: 9, rise: 0.005, spin: 0.004 },
  { to: -1, far: 19, rise: 0.035, spin: 0.006 },
].map((q, i) => {
  // the middle of the piece, for a fist coming from the right
  let [n, x, y] = [0, 0, 0];
  for (let v = -12; v <= 12; v++) for (let u = -12; u <= 12; u++) if (Math.hypot(u, v) <= ROUND.r && pieceAt(u, v) === i) [n, x, y] = [n + 1, x + u, y + v];
  return { ...q, x: x / n, y: y / n };
});

/** The round slab around (0, 0): the level of a pixel, or −1 outside. A flat front, a lit rim at the upper left, a dark one below. */
function roundSlab(x: number, y: number, seed: number): number {
  const d = Math.hypot(x, y);
  const rim = ROUND.r - 1.6 * noise2(Math.atan2(y, x) * 1.9 + 9, 0.5, seed) ** 2;
  if (d > rim) return -1;
  const light = (-x - 1.4 * y) / 1.72; // > 0 towards the upper left
  if (d > rim - 2.2) return light > 3 ? L.hot : light > -4 ? L.body : L.dark;
  const grain = noise2(x * 0.3 + 40, y * 0.3 + 40, seed + 3);
  return light > 1 ? (grain < 0.25 ? L.body : L.bright) : grain > 0.7 ? L.bright : grain < 0.3 ? L.dim : L.body;
}

/** The part `own` of the round slab, turned about the point `m` of it, which is put on pixel (x, y). */
function piece(target: PixelTarget, x: number, y: number, turn: number, m: Point, own: (u: number, v: number) => boolean, ramp: Ramp, seed: number): void {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const R = Math.ceil(ROUND.r + Math.hypot(m.x, m.y));
  for (let j = -R; j <= R; j++) {
    for (let i = -R; i <= R; i++) {
      const [u, v] = [cos * i + sin * j + m.x, -sin * i + cos * j + m.y];
      const level = own(u, v) ? roundSlab(u, v, seed) : -1;
      // a little moss on the edge of one piece
      if (level >= 0) target.put(Math.round(x) + i, Math.round(y) + j, at(Math.hypot(u - 7, v - 7.5) < 1.7 ? RAMPS.moss : ramp, level));
    }
  }
}

export const slabBreak: FxEffect<BlowParams> = {
  name: 'slab-break',
  durationMs: () => BREAK_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= BREAK_MS) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const f = p.forward;
    const c = { x: p.at.x + f * ROUND.past, y: p.at.y + ROUND.down };
    if (t < HERO_MS) {
      // from the knuckles down, wider and wider: one shape with the round slab
      const wide = ROUND.r + (t < 16 ? 0.5 : 1.5);
      capsule(target, p.at.x + 0.5, p.at.y + 0.5, c.x + 0.5, c.y + 0.5, (u) => lerp(2.5, wide, u ** 1.4), () => at(ramp, L.white));
      disc(target, c.x + 0.5, c.y + 0.5, wide, at(ramp, L.white));
      return;
    }
    const rim = at(ramp, L.shadow);
    if (t < PART_MS) {
      disc(target, c.x + 0.5, c.y + 0.5, ROUND.r - 2, rim); // nothing shows through the cracks
      inked(target, rim, (q) => piece(q, c.x, c.y, 0, { x: 0, y: 0 }, (u, v) => !cracked(-f * u, v, 5 + 20 * seg(t, HERO_MS, HERO_MS + CRACKING_MS)), ramp, seed));
      return;
    }
    const age = t - PART_MS;
    const late = seg(t, 250, BREAK_MS);
    const ground = p.groundY ?? Infinity;
    const above = masked(target, (_x, y) => y <= ground); // nothing sinks below the row the feet stand on
    // a little dust where the pieces come down
    if (p.groundY !== undefined) {
      for (let i = 0; i < 4; i++) {
        const T = t - 190 - 12 * i;
        if (T < 0) continue;
        dustPuff(target, c.x + (i % 2 ? -f : f) * (4 + 4 * i + 0.03 * T), ground - 2, Math.min(4, 1.5 + T * 0.03), { ground, thin: 0.25 + 0.75 * seg(T, 40, 190), ramp, seed: seed + 17 * i });
      }
    }
    PIECES.forEach((q, i) => {
      const side = f * q.to;
      const m = { x: -f * q.x, y: q.y };
      const y = Math.min(ground - 5, c.y + m.y - q.rise * age + FALL_G * age * age);
      inked(crumbling(above, late, seed + 5 * i), rim, (b) =>
        piece(b, c.x + m.x + side * q.far * outCubic(clamp01(age / 280)), y, side * q.spin * age, m, (u, v) => pieceAt(-f * u, v) === i && !cracked(-f * u, v, 40), ramp, seed));
    });
    // chips out of the cracks, one to each side
    for (const [i, side] of [-1, 1].entries()) {
      const y = Math.min(ground - 1, Math.round(c.y + randRange(-0.05, 0.03, seed, 92, i) * age + 0.001 * age * age));
      const x = c.x + side * randRange(8, 14, seed, 91, i) * outCubic(clamp01(age / 280));
      inked(crumbling(above, late, seed + 60 + i), rim, (b) => glyph(b, Math.round(x), y, STONES[2 + i], palette(ramp)));
    }
  },
};
