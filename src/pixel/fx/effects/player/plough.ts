/**
 * astronomer: the Plough. Star by star it grows out of the mouth of his raised telescope, joined up by thin lines: the handle first, then
 * the bowl above it, open towards the target. The bowl fills with light, tips it out, and the seven stars fall on the target one after
 * another. Each stays where it lands, and as they land the lines join them up again: the same Plough, the same way up. No ring, no disc.
 *
 * Pixel (site.x, site.y) is the lip of the bowl, 12 cells in front of the telescope's mouth and 20 above it. The drawing keeps clear of the
 * score above the stage and of the enemy that stands closest (17 cells in front of the mouth, 31 above it).
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS } from '../../color';
import { clamp01, inQuad, lerp, outBack, outQuad, seg } from '../../ease';
import { dither, line, sparkle } from '../../raster';
import { randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { crumbling, flat, inked } from '../enemy/brush';
import { HERO_FRACTION } from '../magicCircle';
import { flightPoint, type FlightPath } from '../orb';
import { RELEASE_MS } from '../spellCast';

const GOLD = RAMPS.holy;
/** x forwards, y down, and how long the arms of the star are; in the order in which they light up, from the telescope to the lip */
type Star = readonly [x: number, y: number, arm: number];
const STARS: readonly Star[] = [[-12, 20, 2], [-5, 18, 3], [-3, 12, 3], [-4, 5, 2], [-13, 1, 3], [-10, -7, 3], [0, -5, 4]];
const LINKS: readonly (readonly [number, number])[] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]];
/** the bowl: these four */
const BOWL = [3, 4, 5, 6] as const;
/** small stars around it that belong to nothing */
const DUST: readonly (readonly [number, number])[] = [[-10, 9], [3, 12], [-16, -5], [5, 3], [0, 17], [-5, -10]];
/** They fall in this order, one every STEP_MS: the first is the joint of bowl and handle, and lands on the middle of the target. */
const FALL = [3, 4, 5, 6, 2, 1, 0] as const;
const STEP_MS = 36;
const JOINT = STARS[FALL[0]];
/** on the target it is drawn this much larger, so that the lines are longer than the stars are wide */
const LARGER = 1.35;
const ARC = -9;
const LANDED_MS = STEP_MS * (FALL.length - 1);
const HELD_MS = LANDED_MS + 190;
const PLOUGH_MS = HELD_MS + 110;

const put = (s: CastSite, [x, y]: readonly [number, number, number?]): Point => ({ x: s.x + s.dir * x, y: s.y + y });
/** where star i ends up when the joint lands on p */
const onTarget = (s: CastSite, p: Point, i: number): Point => ({
  x: p.x + s.dir * Math.round((STARS[i][0] - JOINT[0]) * LARGER),
  y: p.y + Math.round((STARS[i][1] - JOINT[1]) * LARGER),
});

function star(t: PixelTarget, p: Point, arm: number): void {
  if (arm >= 0.5) sparkle(t, p.x, p.y, arm, at(GOLD, L.white), at(GOLD, L.hot), at(GOLD, L.bright));
}

/** Everything with one dark rim round it: lines below, stars on top. `lit` = how far a light has run along the lines (in links). */
function plough(target: PixelTarget, s: CastSite, spots: readonly Point[], arms: readonly number[], drawn: readonly number[], lit = -9): void {
  inked(target, at(s.ramp, L.shadow), (t) => {
    LINKS.forEach(([a, b], i) => {
      if (drawn[i] <= 0) return;
      line(t, spots[a].x, spots[a].y, spots[b].x, spots[b].y, (u) => at(s.ramp, Math.abs(i + u - lit) < 0.35 ? L.white : L.bright), drawn[i]);
    });
    arms.forEach((arm, i) => star(t, spots[i], arm));
  });
}

/** The light in the bowl, from its bottom (0) up to the brim (1). */
function light(target: PixelTarget, s: CastSite, full: number): void {
  if (full <= 0) return;
  const c = BOWL.map((i) => put(s, STARS[i]));
  const inside = (x: number, y: number) =>
    c.every((a, i) => {
      const b = c[(i + 1) % c.length];
      return ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) * s.dir > 1.5 * Math.hypot(b.x - a.x, b.y - a.y);
    });
  // the bottom is the side away from the target
  const [b0, b1, lip] = [c[1], c[2], c[0]];
  const deep = (x: number, y: number) => ((b1.x - b0.x) * (y - b0.y) - (b1.y - b0.y) * (x - b0.x)) / Math.hypot(b1.x - b0.x, b1.y - b0.y);
  const brim = Math.abs(deep(lip.x, lip.y));
  for (let y = s.y - 12; y <= s.y + 8; y++) {
    for (let x = s.x - 14; x <= s.x + 14; x++) {
      if (!inside(x, y)) continue;
      const d = Math.abs(deep(x, y)) / brim;
      if (d < full) target.put(x, y, at(s.ramp, d > full - 0.2 ? L.hot : dither(x, y, 0.5) ? L.bright : L.body));
    }
  }
}

/** A falling star: arms that turn over, and a tail of blue behind it. `back` = where it was a moment ago. */
function falling(target: PixelTarget, s: CastSite, p: Point, back: Point, arm: number, t: number): void {
  const q = { x: Math.round(p.x), y: Math.round(p.y) };
  inked(target, at(s.ramp, L.shadow), (b) => {
    line(b, Math.round(back.x), Math.round(back.y), q.x, q.y, (u) => at(s.ramp, u < 0.35 ? L.body : u < 0.7 ? L.bright : L.hot));
    line(b, Math.round(lerp(back.x, q.x, 0.45)), Math.round(lerp(back.y, q.y, 0.45)) + 1, q.x, q.y + 1, at(s.ramp, L.bright));
    star(b, q, Math.floor(t / 45) % 2 ? arm : arm + 1);
  });
}

/** Star number k of the fall at `tf` ms after the first one left: still on its way to the lip, in the air, or down (null). */
function fall(s: CastSite, f: Pick<FlightPath, 'durationMs'>, middle: Point, k: number, tf: number): { p: Point; back: Point; t: number } | null {
  const i = FALL[k];
  const t = tf - k * STEP_MS;
  if (t >= f.durationMs) return null;
  if (t < 0) {
    // drawn to the lip, faster and faster, from the moment the white has gone
    const from = put(s, STARS[i]);
    const way = (ms: number) => inQuad(seg(ms, -RELEASE_MS * (1 - HERO_FRACTION) - k * STEP_MS, 0));
    const spot = (ms: number) => ({ x: lerp(from.x, s.x, way(ms)), y: lerp(from.y, s.y, way(ms)) });
    return { p: spot(t), back: spot(t - 16), t: tf + RELEASE_MS };
  }
  const own: FlightPath = { from: { x: s.x, y: s.y }, to: () => onTarget(s, middle, i), durationMs: f.durationMs, arc: ARC };
  return { p: flightPoint(own, t), back: flightPoint(own, Math.max(0, t - 42)), t: tf + RELEASE_MS };
}

const FALLING_ARM = 3;
function rain(target: PixelTarget, s: CastSite, durationMs: number, middle: Point, tf: number): void {
  for (let k = FALL.length - 1; k >= 0; k--) {
    const q = fall(s, { durationMs }, middle, k, tf);
    if (q) falling(target, s, q.p, q.back, k === 0 ? FALLING_ARM + 1 : Math.min(FALLING_ARM, STARS[FALL[k]][2]), q.t + k * 23);
  }
}

export const ploughLook: CastLook = {
  name: 'plough',
  impactMs: PLOUGH_MS,
  arc: ARC,
  otherRamps: [GOLD],

  unfold(target, s, t, motionMs, charge) {
    const c = charge ? charging(s.windowMs, t) : 0;
    const n = STARS.length;
    // one star after another; between two of them the line runs on
    const step = FIGURE_DONE / (n + 1);
    const lamp = (i: number) => writing(s.windowMs, t, i * step, (i + 1.2) * step);
    const run = c > 0 ? c * 1.5 * LINKS.length : -9;
    const arms = STARS.map(([, , arm], i) => {
      const u = i === 0 ? Math.max(0.35, lamp(0)) : lamp(i);
      if (u <= 0) return 0;
      return Math.max(1, Math.round(arm * outBack(u, 2.2))) + (Math.abs(run - i) < 0.8 && arm < 4 ? 1 : 0);
    });
    const drawn = LINKS.map((_, i) => writing(s.windowMs, t, (i + 0.6) * step, (i + 1.4) * step));
    DUST.forEach((d, i) => {
      if (writing(s.windowMs, t, 0, FIGURE_DONE) < (i + 1) / (DUST.length + 1)) return;
      const p = put(s, d);
      target.put(p.x, p.y, at(s.ramp, Math.floor(motionMs / 90 + i * 1.7) % 3 === 0 ? L.hot : L.body));
    });
    light(target, s, outQuad(seg(c, 0.15, 0.95)));
    plough(target, s, STARS.map((q) => put(s, q)), arms, drawn, run);
  },

  release(target, s, u) {
    if (u < HERO_FRACTION) {
      // stars and lines only: with the bowl in white as well it was a lump
      light(target, s, 1);
      plough(flat(target, at(GOLD, L.white)), s, STARS.map((q) => put(s, q)), STARS.map((q) => q[2]), LINKS.map(() => 1));
      return;
    }
    // the light runs out over the lip, and the stars go after it
    const middle = s.aim ?? { x: s.x + s.dir * 60, y: s.y + 20 };
    light(target, s, 1 - seg(u, HERO_FRACTION, 0.8));
    const spots = STARS.map((q) => put(s, q));
    const tf = (u - 1) * RELEASE_MS;
    FALL.forEach((i, k) => {
      const q = fall(s, { durationMs: 1 }, middle, k, tf - 0.001);
      if (q) spots[i] = { x: Math.round(q.p.x), y: Math.round(q.p.y) };
    });
    plough(target, s, spots, STARS.map((q) => q[2]), LINKS.map(() => (u < 0.62 ? 1 : 0)));
  },

  flight(target, s, f, tf) {
    rain(target, s, f.durationMs, f.to(tf), tf);
  },

  missile(target, s, p, tf) {
    falling(target, s, p, { x: p.x - s.dir * 7, y: p.y - 3 }, FALLING_ARM + 1, tf);
  },

  impact(target, s, p, _velocity, t) {
    const out = crumbling(target, seg(t, HELD_MS, PLOUGH_MS), s.seed);
    const spots = STARS.map((_, i) => onTarget(s, p, i));
    const landed = STARS.map((_, i) => t - FALL.indexOf(i as (typeof FALL)[number]) * STEP_MS);
    // when the last line is in, the whole of it lights up once
    const joined = LANDED_MS + 40;
    const flash = t >= joined && t < joined + 34;
    const pen = flash ? flat(out, at(GOLD, L.white)) : out;
    // lines wait for both their stars, then run from the one that came first
    inked(pen, at(s.ramp, L.shadow), (b) => {
      for (const [i, j] of LINKS) {
        const [a, z] = landed[i] >= landed[j] ? [i, j] : [j, i];
        const u = clamp01(landed[z] / 40);
        if (u > 0) line(b, spots[a].x, spots[a].y, spots[z].x, spots[z].y, at(s.ramp, u < 1 ? L.white : L.hot), u); // paler than in the sky: some of them wear blue
      }
      STARS.forEach(([, , arm], i) => {
        const age = landed[i];
        if (age < 0) return;
        const big = arm + 1;
        if (age < 28) sparkle(b, spots[i].x, spots[i].y, big + 3, at(GOLD, L.white), at(GOLD, L.white), at(GOLD, L.white));
        else star(b, spots[i], big + (age < 70 ? 1 : 0));
      });
    });
    // a few splinters of light where each one strikes
    STARS.forEach((_, i) => {
      const age = landed[i];
      if (age < 28 || age > 170) return;
      for (let k = 0; k < 3; k++) {
        const a = randRange(0, 2, s.seed, i, k) * Math.PI;
        const r = 4 + 9 * outQuad(age / 170) * randRange(0.6, 1, s.seed, i, k + 9);
        out.put(Math.round(spots[i].x + Math.cos(a) * r), Math.round(spots[i].y + Math.sin(a) * r * 0.8), at(age < 90 ? GOLD : s.ramp, age < 90 ? L.hot : L.bright));
      }
    });
    // the others are still on their way
    if (s.shotMs !== undefined) rain(target, s, Math.max(1, s.shotMs - t - RELEASE_MS), p, s.shotMs - RELEASE_MS);
  },
};
