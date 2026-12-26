/**
 * ninja: the art of the clones. From her first drawing on a light grows on her fingertips and smoke curls round her feet; she holds up two fingers
 * (the sign), the light runs up them and the smoke shoots off to two places, where it bursts: two clones of her, her own shadow with a red mask,
 * one in the air and one low on the ground. All three throw a star with a paper charm tied to it, from three directions and one after another;
 * hers comes first. The clones turn to smoke, the charms burn up and go off: three small sharp bangs with scraps of paper.
 * Apart from: rogue (three knives out of one hand), assassin (flat shades of a dash, black smoke), fire_mage and hellhound (large flames).
 *
 * Pixel (site.x, site.y) is the tip of her raised fingers, and from `hit` on the hand that has thrown; the hand in the drawings is always empty.
 * The clones' outlines are her own drawings (ninjaShapes.ts).
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS, type Packed } from '../../color';
import { TAU, clamp, clamp01, inQuad, lerp, outBack, outCubic, outQuad, seg, smoothstep, wrapAngle } from '../../ease';
import { disc } from '../../raster';
import { randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { burst, crumbling, flat, inked, whiteSmear } from '../enemy/brush';
import { CHARGE_MS, HERO_FRACTION } from '../magicCircle';
import type { FlightPath } from '../orb';
import { RELEASE_MS } from '../spellCast';
import { CLONES, FEET, HANDS, SELF, TIPS, type Shape } from './ninjaShapes';

const RED = RAMPS.scarlet;
/** the black of her own clothes */
const NIGHT = RAMPS.basalt;
const GOLD = RAMPS.holy;
const PAPER = RAMPS.bone;
const SMOKE = RAMPS.steam;

// ---- where things are ----

/** x forwards from her feet, y up from the ground */
interface Spot {
  x: number;
  y: number;
}
/** her feet on the layer; `thrown` = the hand has thrown (the site is another cell of the drawing then) */
function feet(s: CastSite, thrown: boolean): Point {
  const [hx, hy] = HANDS[thrown ? 1 : 0];
  return { x: s.x - s.dir * (hx - FEET[0]), y: s.y + FEET[1] - hy };
}
const put = (s: CastSite, o: Point, p: Spot): Point => ({ x: o.x + s.dir * Math.round(p.x), y: o.y - Math.round(p.y) });

/** From her feet to the front of the enemy, when there is one: his chest is about this far behind his front. */
const FRONT = 38;
const ROOM = 100;
const room = (s: CastSite, o: Point): number => (s.stands ? (s.stands.x - o.x) * s.dir - FRONT : ROOM);

type Who = 'leap' | 'low';
/**
 * The middle of each clone. On every stage with room for them (100 cells) they touch neither each other nor her: 22 cells apart is what their drawings
 * need. They come closer to her when the enemy does: what is behind her is hidden, never her face.
 */
const APART = 22;
export function spotsIn(free: number): Record<Who, Spot> {
  const x = clamp(free - 34, 30, 72);
  return { leap: { x, y: 54 }, low: { x: Math.max(20, x - APART), y: 13 } };
}
const spotOf = (s: CastSite, o: Point, who: Who): Spot => spotsIn(room(s, o))[who];

// ---- the clones ----

interface Cell {
  x: number;
  y: number;
  c: string;
  /** on the outline: 1 = behind, where the red light falls on a part that is wide enough; 2 = the rest of it */
  rim: 0 | 1 | 2;
}
const cellsOf = new Map<Shape, Cell[]>();
function cells(shape: Shape): Cell[] {
  let list = cellsOf.get(shape);
  if (list) return list;
  const has = (x: number, y: number) => (shape.rows[y]?.[x] ?? '.') !== '.';
  list = [];
  shape.rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c === '.') return;
      const lit = !has(x - 1, y) && has(x + 1, y) && has(x + 2, y);
      const edge = !has(x - 1, y) || !has(x + 1, y) || !has(x, y - 1) || !has(x, y + 1);
      list!.push({ x: x - shape.middle[0], y: y - shape.middle[1], c, rim: lit ? 1 : edge ? 2 : 0 });
    }),
  );
  cellsOf.set(shape, list);
  return list;
}

function clone(target: PixelTarget, s: CastSite, shape: Shape, p: Point, white = false): void {
  // each of her colours, darker than on her: a shadow, not a third person. Only the mask keeps its red, and the eye has a glint
  const ink: Record<string, Packed> = {
    k: at(NIGHT, L.shadow),
    d: at(NIGHT, L.shadow),
    m: at(NIGHT, L.dark),
    s: at(NIGHT, L.dim),
    e: at(PAPER, L.white),
    f: at(NIGHT, L.bright),
    r: at(RED, L.dim),
    R: at(RED, L.body),
  };
  for (const { x, y, c, rim } of cells(shape)) {
    const skin = c === 'f' || c === 'r' || c === 'R';
    target.put(p.x + s.dir * x, p.y + y, white ? at(s.ramp, L.white) : rim === 1 ? at(RED, L.body) : rim === 2 && !skin ? at(NIGHT, L.bright) : ink[c]);
  }
}
const handOf = (s: CastSite, shape: Shape, p: Point): Point => ({ x: p.x + s.dir * (shape.hand[0] - shape.middle[0]), y: p.y + shape.hand[1] - shape.middle[1] });

/** Not where she is herself: for what stands behind her. */
function behindHer(target: PixelTarget, s: CastSite, thrown: boolean): PixelTarget {
  const rows = SELF[thrown ? 1 : 0];
  const [hx, hy] = HANDS[thrown ? 1 : 0];
  return {
    put(x, y, c) {
      const [cx, cy] = [(Math.floor(x) - s.x) * s.dir + hx, Math.floor(y) - s.y + hy];
      const row = cx >= 0 && cx < 64 ? rows[cy] : undefined;
      if (!row || !((parseInt(row[cx >> 2], 16) >> (3 - (cx & 3))) & 1)) target.put(x, y, c);
    },
  };
}

// ---- smoke ----

/** A ball of smoke: lobes round a middle, lit from above, with an outline. `gone` 0..1: the lobes part, rise and shrink to nothing. */
function puff(target: PixelTarget, s: CastSite, ground: number, p: Point, r: number, gone: number, seed: number): void {
  if (gone >= 1 || r < 1) return;
  const lobes: { x: number; y: number; r: number }[] = [{ x: p.x, y: p.y, r: r * 0.72 * clamp01(1 - 2.6 * gone) }];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + randRange(-0.3, 0.3, s.seed, seed, i);
    const far = r * 0.6 * randRange(0.85, 1.1, s.seed, seed, i, 1) * (1 + (i % 2 ? 1.3 : 0.35) * outCubic(gone));
    const wide = r * randRange(0.42, 0.62, s.seed, seed, i, 2) * clamp01(1 - gone * randRange(1, 1.7, s.seed, seed, i, 3));
    const [x, y] = [p.x + Math.cos(a) * far, p.y + Math.sin(a) * far * 0.8 - 6 * gone];
    lobes.push({ x, y, r: wide });
    // alone it would be a ball: a smaller one at its side
    if (gone > 0) lobes.push({ x: x - Math.cos(a * 2 + i) * wide * 0.8, y: y + wide * 0.35, r: wide * 0.68 });
  }
  billow(target, ground, lobes);
}
/** `ground`: the row under her feet; the smoke lies on it */
function billow(target: PixelTarget, ground: number, all: readonly { x: number; y: number; r: number }[]): void {
  const lobes = all.map((b) => ({ ...b, y: Math.min(b.y, ground - b.r) }));
  inked(target, at(SMOKE, L.dim), (t) => {
    for (const [lift, part, level] of [[0, 1, L.body], [-0.14, 0.82, L.bright], [-0.36, 0.42, L.white]] as const) {
      for (const b of lobes) if (b.r >= 0.8) disc(t, b.x, b.y + lift * b.r * 2, Math.max(0.6, b.r * part), at(SMOKE, level));
    }
  });
}

// ---- the stars ----

/** Four curved blades, all bent the same way: with straight arms it would be dark_nun's cross. */
const BLADES = 4;
const STEP = TAU / BLADES;
const R = 11;
const SMALL = 0.74;

function star(target: PixelTarget, s: CastSite, p: Point, turn: number, size = 1): void {
  const [cx, cy, r0] = [p.x + 0.5, p.y + 0.5, R * size];
  inked(target, at(s.ramp, L.shadow), (t) => {
    const n = Math.ceil(r0) + 1;
    for (let y = -n; y <= n; y++) {
      for (let x = -n; x <= n; x++) {
        const d = Math.hypot(x, y);
        if (d < 2 * size || d > r0) continue;
        const a = Math.atan2(y, x) * s.dir - turn - (0.75 * STEP * d) / r0;
        const off = wrapAngle(a + STEP / 2 + Math.PI * 4) % STEP - STEP / 2;
        const edge = r0 * (0.36 + 0.64 * (1 - (2 * Math.abs(off)) / STEP) ** 1.8);
        if (d > edge) continue;
        t.put(cx + x, cy + y, at(s.ramp, d < 3.2 * size ? L.hot : edge - d < 1.3 ? (off > 0 ? L.bright : L.white) : off > 0 ? L.dim : L.body));
      }
    }
  });
}
const spin = (ms: number): number => (Math.floor(ms / 34) * STEP) / 3;

/** The charm: a long strip of paper on a red cord with one red rune on it. It runs from the star along `way`; `burnt` 0..1 = from its end up. */
const CORD = 3;
const LONG = 17;
/** The rune, along the strip: a stroke with hooks to both sides in turn, so that it is no digit, no letter and no sign of a sum. */
const RUNE = ['.#.', '##.', '.#.', '.##', '.#.', '##.', '.#.'];
function charm(target: PixelTarget, p: Point, way: number, t: number, size: number, burnt = 0, sway = 1): void {
  const long = LONG * lerp(0.75, 1, size);
  const half = size < 0.9 ? 1.5 : 2.5;
  const [ux, uy] = [Math.cos(way), Math.sin(way)];
  const wave = (d: number) => Math.sin(d / 3.6 - t / 42) * sway * (d / (CORD + long)) * 2.4;
  const from = R * size * 0.7;
  for (let d = 0; d < CORD; d += 0.5) target.put(p.x + 0.5 + ux * (from + d) - uy * wave(d), p.y + 0.5 + uy * (from + d) + ux * wave(d), at(RED, L.bright));
  inked(target, at(PAPER, L.shadow), (b) => {
    for (let d = 0; d <= long * (1 - burnt); d += 0.5) {
      const m = wave(CORD + d);
      for (let o = -half; o <= half; o += 0.5) {
        const q = d / long;
        const edge = Math.abs(o) > half - 0.6;
        const sign = !edge && RUNE[Math.floor((q - 0.24) * long)]?.[Math.round(o) + 1] === '#';
        const fire = burnt > 0 && d > long * (1 - burnt) - 2;
        b.put(p.x + 0.5 + ux * (from + CORD + d) - uy * (m + o), p.y + 0.5 + uy * (from + CORD + d) + ux * (m + o), fire ? at(GOLD, L.white) : sign ? at(RED, L.body) : at(PAPER, edge ? L.bright : L.white));
      }
    }
  });
}

/** It flaps in full once it is clear of her: next to her hand its end would touch her face. */
const swayAt = (tf: number): number => lerp(0.3, 1, clamp01(tf / 90));

/** A star on its way with its charm behind it. */
function flying(target: PixelTarget, s: CastSite, p: Point, way: number, t: number, size: number, out = 1): void {
  if (out > 0.2) charm(target, p, way + Math.PI, t, size, 0, swayAt(t));
  star(target, s, p, spin(t), size);
}

// ---- who throws when ----

/** ms after her star has left: the clone's hand comes down, its star leaves it, it turns to smoke; and how long after hers its star strikes, where */
const PLAN = {
  leap: { swing: 6, leaves: 22, poof: 104, late: 34, hit: { x: 5, y: -15 } },
  low: { swing: 42, leaves: 58, poof: 146, late: 72, hit: { x: 3, y: 15 } },
} as const;
const POOF_MS = 120;
const WHO = ['leap', 'low'] as const;
const shapeOf = (who: Who, thrown: boolean): Shape => (who === 'leap' ? (thrown ? CLONES.leapThrow : CLONES.leapReady) : thrown ? CLONES.lowThrow : CLONES.lowReady);

/** The clones from `hit` on; tf = ms since her star left (below 0: it is still in her hand). */
function throwing(target: PixelTarget, s: CastSite, tf: number, flash = false): void {
  const o = feet(s, true);
  const back = behindHer(target, s, true);
  for (const who of WHO) {
    const plan = PLAN[who];
    const thrown = tf >= plan.swing;
    const spot = spotOf(s, o, who);
    const p = put(s, o, { x: spot.x + (thrown ? 2 : -Math.round(2 * seg(tf, -90, plan.swing - 10))), y: spot.y });
    const gone = seg(tf, plan.poof, plan.poof + POOF_MS);
    if (tf < plan.poof + 24) {
      const shape = shapeOf(who, thrown);
      if (tf < plan.leaves) star(back, s, handOf(s, shape, p), spin(tf + 200), SMALL);
      clone(back, s, shape, p, flash);
    }
    if (tf >= plan.poof) puff(back, s, o.y, p, 17 * outQuad(seg(gone, 0, 0.35)) + 4 * gone, seg(gone, 0.28, 1), who === 'leap' ? 21 : 22);
  }
}

/** The stars of the clones that have left and not struck yet. */
function theirs(target: PixelTarget, s: CastSite, to: Point, durationMs: number, tf: number): void {
  const o = feet(s, true);
  for (const who of WHO) {
    const { leaves, late, hit } = PLAN[who];
    const whole = durationMs + late - leaves;
    const t = tf - leaves;
    if (t < 0 || t >= whole) continue;
    const from = handOf(s, shapeOf(who, true), put(s, o, { ...spotOf(s, o, who), x: spotOf(s, o, who).x + 2 }));
    const end = { x: to.x + s.dir * hit.x, y: to.y + hit.y };
    const u = t / whole;
    // the one from above dips, the one from below rises: both bend towards him at the end
    const bow = (who === 'leap' ? -9 : 7) * Math.sin(Math.PI * u);
    const p = { x: Math.round(lerp(from.x, end.x, u)), y: Math.round(lerp(from.y, end.y, u) + bow) };
    const way = Math.atan2(end.y - from.y + (who === 'leap' ? -9 : 7) * Math.PI * Math.cos(Math.PI * u), end.x - from.x);
    flying(target, s, p, way, t, SMALL, clamp01(t / 40));
  }
}

// ---- the bangs ----

const IMPACT_MS = 540;
/** ms from her hit: her star, that of the leaping one, that of the low one; when each goes off */
const BANGS = [
  { late: 0, bang: 196, size: 1, hit: { x: -4, y: 0 } },
  { late: PLAN.leap.late, bang: 130, size: SMALL, hit: PLAN.leap.hit },
  { late: PLAN.low.late, bang: 164, size: SMALL, hit: PLAN.low.hit },
] as const;
/** Seen from the moment he falls, the rest is over in this time: the next enemy comes 300 ms after it. */
const LEFT_MS = 272;
const KEEPS_MS = 50;
/** The clock of all that is left of the attack once hers has struck: faster when the enemy has fallen. */
function bangClock(t: number, fell: number | null | undefined): number {
  if (fell === null || fell === undefined) return t;
  const from = Math.max(0, fell + KEEPS_MS);
  if (t <= from) return t;
  const left = fell + LEFT_MS - from;
  return left <= 0 ? IMPACT_MS : from + (t - from) * Math.max(1, (IMPACT_MS - from) / left);
}

function bang(target: PixelTarget, s: CastSite, p: Point, t: number, size: number, seed: number): void {
  const u = seg(t, 0, 130);
  if (u < 1) {
    const r = (7 + 9 * outCubic(u)) * lerp(0.8, 1.1, size);
    const spikes = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * TAU + randRange(-0.25, 0.25, s.seed, seed, i), r: r * (i % 2 ? 0.72 : 1.12) }));
    const b = crumbling(target, seg(u, 0.4, 1), s.seed + seed);
    const heat = u < 0.18 ? 2 : u < 0.5 ? 1 : 0;
    inked(b, at(RED, u < 0.5 ? L.dim : L.dark), (q) =>
      burst(q, p.x + 0.5, p.y + 0.5, spikes, r * 0.52, (k) => (heat === 2 ? at(GOLD, L.white) : k < 0.34 + 0.2 * heat ? at(GOLD, heat ? L.white : L.bright) : k < 0.72 ? at(GOLD, heat ? L.hot : L.body) : at(RED, heat ? L.bright : L.body))),
    );
  }
  // scraps of the charm: they fly off, turn and sink, their edges charred
  for (let i = 0; i < 6; i++) {
    const life = randRange(190, 300, s.seed, seed, i, 4);
    const q = t / life;
    if (q >= 1 || t < 12) continue;
    const a = -Math.PI / 2 - s.dir * randRange(-0.9, 1.9, s.seed, seed, i, 5);
    const far = randRange(12, 26, s.seed, seed, i, 6) * outCubic(q);
    const [x, y] = [p.x + Math.cos(a) * far + Math.sin(q * 9 + i) * 1.5, p.y + Math.sin(a) * far * 0.8 + 16 * inQuad(q)];
    const wide = Math.abs(Math.cos(q * 8 + i)) > 0.45;
    const c = at(PAPER, q < 0.7 ? L.white : L.bright);
    target.put(x, y, c);
    target.put(x + 1, y, c);
    if (wide) {
      target.put(x, y + 1, c);
      target.put(x + 1, y + 1, at(PAPER, L.body));
    }
    target.put(x + (i % 2 ? 2 : -1), y + (wide ? 1 : 0), at(RED, q < 0.45 ? L.bright : L.dim));
  }
}

// ---- the look ----

/** Before cast_start: the light on her fingertips, wherever they are in that drawing (t = ms since the first one). It gathers sparks and grows. */
function kindling(target: PixelTarget, s: CastSite, lead: number, t: number): void {
  const [, x, y] = [...TIPS].reverse().find(([from]) => t >= from) ?? TIPS[0];
  const tip = { x: s.x + s.dir * (x - HANDS[0][0]), y: s.y + y - HANDS[0][1] };
  const u = clamp01(t / lead);
  for (let i = 0; i < 6; i++) {
    const q = (u * 2.6 + i / 6) % 1;
    const a = (i / 6) * TAU + randRange(-0.4, 0.4, s.seed, 60, i) + u;
    const r = lerp(11, 2, inQuad(q));
    // none that was already on its way at the first drawing
    if (u * 2.6 < q || q < 0.12) continue;
    target.put(tip.x + Math.cos(a) * r, tip.y + Math.sin(a) * r * 0.9, at(RED, q > 0.6 ? L.hot : L.bright));
  }
  const r = 0.6 + 2 * smoothstep(u) + 0.35 * Math.sin(t / 24) * u;
  if (r > 1.2) disc(target, tip.x, tip.y, r + 0.9, at(RED, L.bright));
  disc(target, tip.x, tip.y, r, at(s.ramp, L.white));
}

export const shadowClones: CastLook = {
  name: 'shadow-clones',
  impactMs: IMPACT_MS,
  arc: 0,
  reach: 90,
  early: true,
  otherRamps: [RED, GOLD, PAPER, SMOKE, NIGHT],

  unfold(target, s, t, motionMs, charge) {
    const w = (a: number, b: number) => writing(s.windowMs, t, a, b);
    const c = charge ? charging(s.windowMs, t) : 0;
    const o = feet(s, false);
    const back = behindHer(target, s, false);
    const lead = s.leadMs ?? 0;
    // smoke curls round her feet from the first drawing on and spreads along the ground
    const low = w(0, 0.72);
    if (low < 1) {
      const span = 0.72 * (s.windowMs - CHARGE_MS);
      const grown = outQuad(seg(t, 0, 0.35 * span));
      billow(target, o.y, Array.from({ length: 11 }, (_, i) => {
        const side = i % 2 ? 1 : -1;
        const far = (3 + (i >> 1) * 4.4) * (lead ? 0.7 + 0.4 * outQuad(low) : 0.35 + 0.75 * outQuad(low));
        const p = put(s, o, { x: 3 + side * far, y: 2 + 3 * low + 3 * Math.abs(Math.sin(i * 1.7 + (t / span) * 4)) });
        return { ...p, r: (lead ? 5.4 * outQuad(seg(t, -lead + (i % 5) * 22, 0.35 * span)) : 2 + 3.4 * grown) * randRange(0.75, 1.1, s.seed, 30, i) * clamp01(1.9 * (1 - low) - (i >> 1) * 0.12) };
      }));
    }
    if (t < 0) return kindling(target, s, lead, t + lead);
    for (const who of WHO) {
      const shape = shapeOf(who, false);
      const spot = spotOf(s, o, who);
      const k = who === 'leap' ? 0 : 0.05;
      // a trail of smoke shoots out of it to the place
      const dash = w(0.12 + k, 0.4 + k);
      if (dash > 0 && dash < 1) {
        for (let i = 5; i >= 0; i--) {
          const u = outQuad(clamp01(dash * 1.35 - i * 0.09));
          if (u <= 0) continue;
          const p = put(s, o, { x: lerp(6, spot.x, u), y: who === 'leap' ? lerp(6, spot.y, u ** 0.8) + 10 * Math.sin(Math.PI * u) : lerp(5, 8, u) });
          puff(back, s, o.y, p, 5 - i * 0.6, seg(dash, 0.7, 1), 40 + i);
        }
      }
      // there it bursts, and the clone is in it
      const open = w(0.36 + k, FIGURE_DONE);
      if (open <= 0) continue;
      const come = seg(open, 0.3, 0.85);
      const p = put(s, o, { x: spot.x - (who === 'low' ? 9 * (1 - outBack(come, 1.5)) : 0), y: spot.y - (who === 'leap' ? 12 * (1 - outBack(come, 1.4)) : 0) });
      p.y += who === 'leap' ? Math.round(Math.sin(motionMs / 95) * 0.9) : 0;
      if (c > 0) star(back, s, handOf(s, shape, p), spin(motionMs * 2), SMALL * outBack(c, 1.6));
      if (open > 0.3) clone(back, s, shape, p);
      puff(back, s, o.y, put(s, o, spot), 8 + 15 * outCubic(seg(open, 0, 0.32)), seg(open, 0.3, 1), who === 'leap' ? 11 : 12);
    }
    // the sign: a light runs up the two fingers and opens
    const lit = w(0, 0.12);
    const calm = w(0.16, 0.4);
    const tall = lerp(3 + 9 * lit, 2, calm);
    for (let d = 0; d <= tall; d += 0.5) {
      const half = d < 1 ? 0 : Math.max(0, 1.6 * (1 - d / tall));
      for (let q = -half; q <= half; q += 0.5) target.put(s.x + 0.5 + q, s.y + 1 - d, at(half - Math.abs(q) < 0.5 ? RED : s.ramp, half - Math.abs(q) < 0.5 ? L.hot : L.white));
    }
    target.put(s.x, s.y, at(s.ramp, L.white));
    if (calm < 1) {
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i - 2) * 0.62;
        const r0 = 5 + 6 * outQuad(w(0.02, 0.3));
        for (let d = 0; d < 4 * (1 - calm); d += 0.5) target.put(s.x + 0.5 + Math.cos(a) * (r0 + d), s.y - 2 + Math.sin(a) * (r0 + d), at(d < 2 ? s.ramp : RED, d < 2 ? L.white : L.bright));
      }
    }
    if (c > 0) star(target, s, s, spin(motionMs * 2), outBack(c, 1.4));
  },

  release(target, s, u, motionMs) {
    const flash = u < HERO_FRACTION;
    throwing(target, s, (u - 1) * RELEASE_MS, false);
    if (!flash) charm(target, s, s.dir > 0 ? Math.PI - 0.5 * (1 - u) : 0.5 * (1 - u), motionMs + u * 96, 1, 0, swayAt(0));
    star(flash ? flat(target, at(s.ramp, L.white)) : target, s, s, spin(motionMs * 2 + u * 96));
  },

  flight(target, s, f, tf) {
    throwing(target, s, tf);
    theirs(target, s, f.to(Math.min(tf, f.durationMs)), f.durationMs, tf);
    const [way, p] = place(s, f, tf);
    // the charm leaves her hand level, as `release` ends, and falls in with the path once it is past her face: an enemy close to her stands
    // below her hand, and the tail would point up into it
    const level = s.dir > 0 ? 0 : Math.PI;
    flying(target, s, p, level + Math.atan2(Math.sin(way - level), Math.cos(way - level)) * clamp01(Math.hypot(p.x - f.from.x, p.y - f.from.y) / 30), tf, 1);
  },

  missile(target, s, p, tf) {
    flying(target, s, p, s.dir > 0 ? 0 : Math.PI, tf, 1);
  },

  impact(target, s, p, velocity, t) {
    const way = Math.hypot(velocity.x, velocity.y) > 0.001 ? Math.atan2(velocity.y, velocity.x) : s.dir > 0 ? 0 : Math.PI;
    const clock = bangClock(t, s.fell);
    if (clock >= IMPACT_MS) return;
    if (s.shotMs !== undefined) {
      const flew = s.shotMs - RELEASE_MS - t;
      throwing(target, s, flew + clock);
      theirs(target, s, p, flew, flew + clock);
    }
    const ends = seg(clock, IMPACT_MS - 60, IMPACT_MS);
    BANGS.forEach(({ late, bang: goes, size, hit }, i) => {
      if (clock < late) return;
      const at0 = { x: p.x + s.dir * hit.x, y: p.y + hit.y };
      const age = clock - late;
      if (clock >= goes) {
        bang(crumbling(target, ends, s.seed), s, at0, clock - goes, size, 50 + i * 10);
        return;
      }
      // stuck: it shivers, the charm swings down and burns from its end up
      const swing = smoothstep(seg(age, 10, 90));
      const back = way + Math.PI;
      const down = Math.PI / 2 + s.dir * 0.25;
      charm(target, at0, lerp(back, s.dir > 0 ? down : down, swing), age, size, seg(clock, goes - 85, goes), 1 - swing);
      if (age < 26) {
        if (i === 0) whiteSmear(target, s.ramp, p, velocity, 3, (q, a) => star(q, s, { x: a.x + s.dir * hit.x, y: a.y }, 0.4));
        else star(flat(target, at(s.ramp, L.white)), s, at0, 0.4, size);
        for (let k = 0; k < 4; k++) {
          const a = back + (k - 1.5) * 0.5;
          for (let d = 6; d < 11; d += 0.5) target.put(at0.x + Math.cos(a) * d * size * 1.4, at0.y + Math.sin(a) * d * size * 1.4, at(s.ramp, L.white));
        }
        return;
      }
      const shake = age < 120 ? Math.round(Math.sin(age / 7) * 1.3 * (1 - age / 120)) : 0;
      star(target, s, { x: at0.x, y: at0.y + shake }, 0.4, size);
    });
  },
};

/** From the hand to where the target is now, dead straight and at one speed. */
function place(s: CastSite, f: FlightPath, t: number): [way: number, p: Point] {
  const to = f.to(Math.min(t, f.durationMs));
  const u = clamp01(t / Math.max(1, f.durationMs));
  const [dx, dy] = [to.x - f.from.x, to.y - f.from.y];
  return [Math.hypot(dx, dy) < 4 ? (s.dir > 0 ? 0 : Math.PI) : Math.atan2(dy, dx), { x: Math.round(f.from.x + dx * u), y: Math.round(f.from.y + dy * u) }];
}
