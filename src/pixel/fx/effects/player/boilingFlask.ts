/**
 * alchemist: the flask in his hand comes to the boil. Its vapour rises and writes a six-pointed star with small alchemical
 * signs in front of the flask; there is no ring round it. Then he throws the flask itself: it turns over in eight drawings
 * while the liquid inside stays level. It breaks where it lands: glass, a green splash that runs down, bubbles, a fizzing cloud.
 *
 * The caster's own drawing holds the flask until `hit`; from then on the hand is empty and the flask is drawn here.
 * Pixel (site.x, site.y) is the centre of its bulb. Coordinates below are for a caster facing right.
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS, type Packed, type Ramp } from '../../color';
import { TAU, clamp01, inQuad, lerp, outCubic, outQuad, seg } from '../../ease';
import { capsule, checker, disc, ring } from '../../raster';
import { noise2, rand01, randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { HERO_FRACTION } from '../magicCircle';
import type { FlightPath } from '../orb';
import { burst, crumbling, crystal, facing, flat, inked, trailPoint, whiteSmear } from '../enemy/brush';

const GLASS: Ramp = RAMPS.glass;
const CORK: Ramp = RAMPS.brass;
export const FLASK_IMPACT_MS = 480;
/** the flask turns by an eighth this often */
export const TURN_MS = 32;

/** Everything is drawn for a caster facing right; mirrored about pixel column x for one facing left. */
const own = (target: PixelTarget, x: number, dir: 1 | -1): PixelTarget => facing(target, x, dir === 1 ? -1 : 1);

// ─── the flask ──────────────────────────────────────────────────────────────

/** Sizes of the flask in his hand, measured from the centre of the bulb along the neck. */
const FLASK = { bulb: 4.7, neck: 17.5, lip: 20, cork: 22 } as const;

/**
 * The flask with its bulb centred on pixel p. `turn` counts eighths: 0 = neck up, then the bulb swings forward and the neck
 * falls back (he let go of the neck). The liquid stays level whichever way the glass points. boil 0..1 fills it with light.
 */
function flask(target: PixelTarget, s: CastSite, p: Point, turn: number, t: number, boil = 0): void {
  const a = -TAU / 4 - ((turn % 8) * TAU) / 8;
  const ax = Math.cos(a);
  const ay = Math.sin(a);
  // turned over, the liquid runs into the neck and the level in the bulb sinks
  const level = ay > 0.5 ? 1 : ay > -0.5 ? 0 : -1;
  const slosh = turn % 8 === 0 ? 0 : 0.28 * Math.sin(t / 26);
  inked(own(target, p.x, s.dir), at(GLASS, L.shadow), (b) => {
    for (let y = -24; y <= 24; y++) {
      for (let x = -24; x <= 24; x++) {
        const u = x * ax + y * ay;
        const v = Math.abs(x * ay - y * ax);
        const d = Math.hypot(x, y);
        const inBulb = d <= FLASK.bulb;
        if (!inBulb && (u < 0 || u > FLASK.cork)) continue;
        const px = p.x + x;
        const py = p.y + y;
        // lit from the upper right, like the drawing
        const lit = (x - ax * Math.max(0, u)) * 0.75 - (y - ay * Math.max(0, u)) * 0.65;
        if (inBulb) {
          const depth = y + x * slosh - level;
          if (d > 3.8) b.put(px, py, at(GLASS, lit > 1.6 ? L.white : lit < -1.6 ? L.dim : L.bright));
          else if (depth >= 1) b.put(px, py, at(s.ramp, (rand01(x, y, Math.floor(t / 40)) > 0.86 ? L.hot : depth < 2 ? L.dim : L.body) + 2 * boil));
          else if (depth >= 0) b.put(px, py, at(s.ramp, L.hot + boil));
          else b.put(px, py, at(GLASS, x === 2 && y === -2 ? L.white : L.bright));
        } else if (u <= FLASK.neck) {
          if (v > 1.45) continue;
          const wet = v < 0.8 && y + x * slosh >= level + 1;
          b.put(px, py, wet ? at(s.ramp, L.body + boil) : at(GLASS, lit > 0.4 ? L.white : lit < -0.4 ? L.dim : L.bright));
        } else if (u <= FLASK.lip) {
          if (v <= 2.3) b.put(px, py, at(GLASS, lit > 0.6 ? L.white : lit < -0.9 ? L.dim : L.hot));
        } else if (v <= 1.1) b.put(px, py, at(CORK, lit > 0 ? L.dim : L.dark));
      }
    }
  });
}

/** The boil inside the flask he still holds: light in the liquid, bubbles through it and on top of it, puffs at the cork. */
function boil(target: PixelTarget, s: CastSite, strength: number, motionMs: number): void {
  const b = own(target, s.x, s.dir);
  const rows = 2 + Math.round(2 * strength);
  for (let y = 3; y > 3 - rows - 1; y--) {
    const half = y >= 3 ? 2 : y <= -3 ? 2 : 3;
    for (let x = -half; x <= half; x++) {
      const up = ((motionMs / 45 + rand01(x + 9, s.seed) * 7) | 0) % 7;
      const bubble = 3 - up === y;
      const top = y <= 3 - rows;
      if (top && !bubble && !checker(x, Math.floor(motionMs / 60))) continue;
      b.put(s.x + x, s.y + y, at(s.ramp, bubble || top ? (strength > 0.7 ? L.white : L.hot) : y > 1 ? L.body + strength * 2 : L.bright + strength));
    }
  }
  // the cork hisses: puffs to both sides of the lip, one after another
  for (let i = 0; i < 4; i++) {
    const u = (motionMs / 210 + i / 4) % 1;
    if (u > strength + 0.25) continue;
    const side = i % 2 ? 1 : -1;
    const x = s.x - 3 + side * (3 + 4 * outQuad(u));
    const y = s.y - 20 - 2.5 * u;
    disc(b, x + 0.5, y + 0.5, lerp(0.6, 1.7, u), (d, px, py) => (u > 0.55 && !checker(px, py) ? 0 : at(s.ramp, d < 0.5 ? L.hot : L.bright)));
  }
}

// ─── what the vapour writes ─────────────────────────────────────────────────

/** Centre and reach of the star: in the open air before the neck; its lower left corner stands on the shoulder of the bulb. */
const STAR = { x: 11, y: -10, r: 12.5 } as const;
const corner = (k: number): Point => ({ x: STAR.x + Math.cos(-TAU / 4 + (k * TAU) / 6) * STAR.r, y: STAR.y + Math.sin(-TAU / 4 + (k * TAU) / 6) * STAR.r });
/** Two wisps leave the bulb and write one triangle each: corners in the order they are reached (0 = top, clockwise). */
const WISPS: readonly (readonly Point[])[] = [
  [{ x: 1, y: -3 }, corner(4), corner(0), corner(2), corner(4)],
  [{ x: 4, y: 1 }, corner(3), corner(1), corner(5), corner(3)],
];

const MERCURY = ['#.....#', '.#...#.', '..###..', '.#...#.', '.#...#.', '..###..', '...#...', '.#####.', '...#...'];
const MOON = ['..##.', '.#...', '##...', '##...', '.#...', '..##.'];
const FIRE = ['..#..', '..#..', '.#.#.', '.#.#.', '#####'];
/** centre of each sign, and when it is written */
const SIGNS = [
  { x: -12, y: -19, rows: MOON, from: 0.25, to: 0.55 },
  { x: 7, y: 13, rows: MERCURY, from: 0.4, to: 0.75 },
  { x: 19, y: 11, rows: FIRE, from: 0.6, to: FIGURE_DONE },
] as const;

/** Points along a wisp, a little unsteady; `pull` 0..1 draws the whole star back into the flask, turning as it goes. */
function wisp(s: CastSite, path: readonly Point[], upTo: number, motionMs: number, pull: number): Point[] {
  const out: Point[] = [];
  const lens = path.slice(1).map((q, i) => Math.hypot(q.x - path[i].x, q.y - path[i].y));
  const total = lens.reduce((p, q) => p + q, 0);
  let done = 0;
  for (const [i, len] of lens.entries()) {
    for (let d = 0; d < len; d += 0.8) {
      if (done + d > total * upTo) return out;
      const [p, q] = [path[i], path[i + 1]];
      // the corners stay where they are, the middle of a side sways
      const sway = 0.6 * Math.sin((d / len) * Math.PI) * Math.sin(d * 0.6 + motionMs / 80 + i * 2);
      const nx = -(q.y - p.y) / len;
      const ny = (q.x - p.x) / len;
      let x = lerp(p.x, q.x, d / len) + nx * sway;
      let y = lerp(p.y, q.y, d / len) + ny * sway;
      if (pull > 0) {
        const k = 1 - inQuad(pull);
        const turn = -1.5 * pull;
        [x, y] = [(x * Math.cos(turn) - y * Math.sin(turn)) * k, (x * Math.sin(turn) + y * Math.cos(turn)) * k];
      }
      out.push({ x: s.x + x, y: s.y + y });
    }
    done += len;
  }
  return out;
}

function star(target: PixelTarget, s: CastSite, o: { grown: number; motionMs: number; pull?: number; glow?: number; white?: boolean }): void {
  const { grown, motionMs, pull = 0, glow = 0, white = false } = o;
  if (grown <= 0) return;
  const b = own(target, s.x, s.dir);
  const lines = WISPS.map((w) => wisp(s, w, grown, motionMs, pull));
  inked(b, at(s.ramp, L.dark), (t) => {
    for (const pts of lines) {
      pts.forEach((p, i) => {
        const tip = grown < 1 && i > pts.length - 5;
        // the light runs along the lines towards the flask while it charges
        const lit = white || tip || glow > 1 - i / pts.length;
        disc(t, Math.round(p.x) + 0.5, Math.round(p.y) + 0.5, tip ? 1.5 : 0.6, at(s.ramp, lit ? L.white : L.hot));
      });
    }
  });
  // loose vapour above the lines
  if (pull === 0) lines.forEach((pts, k) => {
    for (let i = 6; i < pts.length; i += 13) {
      const u = (motionMs / 260 + rand01(i, k, s.seed)) % 1;
      const p = pts[i];
      const y = Math.round(p.y - 1 - 4 * u);
      if (y >= s.y - 23) b.put(Math.round(p.x + Math.sin(u * 5 + i) * 1.4), y, at(s.ramp, u < 0.5 ? L.bright : L.body));
    }
  });
}

function signs(target: PixelTarget, s: CastSite, grown: (from: number, to: number) => number, level: Packed): void {
  for (const g of SIGNS) {
    const upTo = grown(g.from, g.to);
    if (upTo <= 0) continue;
    const h = g.rows.length;
    const w = g.rows[0].length;
    // signs are writing: only their place is mirrored
    const x0 = Math.round(s.x + s.dir * g.x) - (w >> 1);
    const y0 = Math.round(s.y + g.y) - (h >> 1);
    inked(target, at(s.ramp, L.shadow), (t) => {
      for (let j = Math.ceil(h * (1 - upTo)); j < h; j++) for (let i = 0; i < w; i++) if (g.rows[j][i] === '#') t.put(x0 + i, y0 + j, level);
    });
  }
}

// ─── in the air ─────────────────────────────────────────────────────────────

const turnAt = (tf: number): number => 1 + Math.floor(Math.max(0, tf) / TURN_MS);

/** Drops thrown off by the turning flask fall behind it, and a thread of vapour hangs where it was. */
function wake(target: PixelTarget, s: CastSite, f: FlightPath, tf: number): void {
  for (let back = 150; back >= 18; back -= 3) {
    const p = trailPoint(f, tf, back);
    if (!p) continue;
    const u = back / 150;
    const y = p.y + Math.round(2.4 * Math.sin((tf - back) / 17) * (0.4 + u) - 3 * u);
    disc(target, p.x + 0.5, y + 0.5, lerp(1.9, 0.6, u), (_d, x, yy) => (checker(x, yy) ? at(s.ramp, u < 0.35 ? L.body : L.dim) : 0));
  }
  const EVERY = 27;
  const LIFE = 190;
  for (let k = Math.max(0, Math.ceil((tf - LIFE) / EVERY)); k * EVERY <= tf; k++) {
    const age = tf - k * EVERY;
    const p = trailPoint(f, tf, age);
    if (!p) continue;
    const a = rand01(s.seed, 31, k) * TAU;
    const x = p.x + s.dir * (Math.cos(a) * 5 + age * 0.03);
    const y = p.y + Math.sin(a) * 5 + randRange(-0.05, 0.02, s.seed, 32, k) * age + 0.00055 * age * age;
    const r = age < 90 ? 1.45 : age < 150 ? 1 : 0.6;
    inked(target, at(s.ramp, L.dark), (t) => disc(t, Math.round(x) + 0.5, Math.round(y) + 0.5, r, (_d, px, py) => at(s.ramp, px <= x && py <= y ? L.white : L.bright)));
  }
}

// ─── where it breaks ────────────────────────────────────────────────────────
// Everything stays within 23 pixels ahead of the hit and 43 below it: there the stage ends behind the enemy closest to its edge.

/** A body of liquid: whatever is drawn becomes one shape with a light upper edge, a dark lower edge and a rim. */
function liquid(target: PixelTarget, ramp: Ramp, seed: number, draw: (t: PixelTarget) => void): void {
  const px = new Map<string, Point>();
  draw({ put: (x, y, c) => c && px.set(`${Math.floor(x)},${Math.floor(y)}`, { x: Math.floor(x), y: Math.floor(y) }) });
  const has = (x: number, y: number) => px.has(`${x},${y}`);
  inked(target, at(ramp, L.shadow), (b) => {
    for (const { x, y } of px.values()) {
      const level = !has(x, y - 1) ? L.hot : !has(x, y + 1) || !has(x + 1, y) ? L.dim : !has(x, y - 2) ? L.bright : noise2(x * 0.3, y * 0.3, seed) > 0.68 ? L.bright : L.body;
      b.put(x, y, at(ramp, level));
    }
  });
}

/** Tongues of the splash: angle, reach. Most of it goes back where the flask came from and to the sides, little upwards (the face). */
const TONGUES = [
  { a: -2.85, r: 21 },
  { a: -2.3, r: 17 },
  { a: -1.75, r: 11 },
  { a: -0.95, r: 14 },
  { a: -0.3, r: 20 },
  { a: 0.35, r: 17 },
  { a: 2.75, r: 16 },
] as const;
/** Runs down from the splash: place, length, start. */
const RUNS = [
  { x: -7, len: 10, from: 70 },
  { x: -3, len: 21, from: 40 },
  { x: 1, len: 14, from: 95 },
  { x: 5, len: 25, from: 55 },
  { x: 9, len: 9, from: 110 },
] as const;
const BLOTS = [
  { x: 0, y: 0, r: 5.6 },
  { x: -7, y: 2, r: 3 },
  { x: 6, y: -3, r: 3.4 },
  { x: 8, y: 2, r: 2.6 },
  { x: 2, y: 4, r: 4.4 },
  { x: -3, y: 5, r: 3 },
] as const;
const BUBBLES = [
  { x: -11, y: 6, r: 3, from: 80, ms: 170 },
  { x: 10, y: 5, r: 3, from: 110, ms: 190 },
  { x: 1, y: 6, r: 2, from: 150, ms: 130 },
  { x: -15, y: 9, r: 2, from: 180, ms: 150 },
  { x: 15, y: 9, r: 2, from: 210, ms: 160 },
  { x: -5, y: 8, r: 3, from: 230, ms: 150 },
  { x: 6, y: 9, r: 2, from: 280, ms: 130 },
] as const;
const PUFFS = [
  { x: -11, y: 6, r: 6 },
  { x: -17, y: 10, r: 4.5 },
  { x: 9, y: 5, r: 6.5 },
  { x: 15, y: 9, r: 4.5 },
  { x: -3, y: 11, r: 5.5 },
  { x: 5, y: 12, r: 5 },
] as const;

function splash(b: PixelTarget, s: CastSite, p: Point, t: number): void {
  const gone = seg(t, 340, FLASK_IMPACT_MS);
  liquid(crumbling(b, gone, s.seed + 3), s.ramp, s.seed, (o) => {
    const spread = outQuad(seg(t, 0, 70));
    const shrink = 1 - 0.45 * seg(t, 200, 460);
    for (const q of BLOTS) disc(o, p.x + 0.5 + q.x * spread, p.y + 0.5 + q.y * spread + 3 * seg(t, 150, 460), q.r * lerp(0.6, 1, spread) * shrink, 1);
    for (const q of RUNS) {
      const len = q.len * outQuad(seg(t, q.from, q.from + 270));
      if (len < 1) continue;
      const x = Math.round(p.x + q.x * spread);
      const top = p.y + 2 + len * 0.55 * inQuad(seg(t, 230, 470));
      capsule(o, x + 1, top, x + 1, p.y + 3 + len, 0.9, 1);
      disc(o, x + 1, p.y + 3 + len, 1.6, 1);
    }
    // thrown out in one piece, then the drop at the end tears off and falls
    const u = seg(t, 12, 300);
    if (u > 0 && u < 1) for (const [i, q] of TONGUES.entries()) {
      const out = q.r * outCubic(u * 1.25);
      const sag = 13 * u * u;
      const root = out * (u < 0.3 ? 0.2 : lerp(0.2, 1, seg(u, 0.3, 0.6)));
      const at0 = (d: number, drop: number): Point => ({ x: p.x + 0.5 + Math.cos(q.a) * d, y: p.y + 0.5 + Math.sin(q.a) * d + drop });
      const [r0, r1] = [at0(root, sag * (root / q.r)), at0(out, sag)];
      const head = (i % 2 ? 2.3 : 1.8) * (1 - 0.65 * seg(u, 0.55, 1));
      capsule(o, r0.x, r0.y, r1.x, r1.y, (v) => lerp(0.8, head, v), 1);
    }
  });
}

function shards(b: PixelTarget, s: CastSite, p: Point, t: number): void {
  const life = 380;
  if (t >= life) return;
  for (let i = 0; i < 9; i++) {
    // to both sides, none straight up: that is the face
    const q = (i + 0.5 * rand01(s.seed, 41, i)) / 8.5;
    const a = -Math.PI * (-0.06 + 1.12 * (q < 0.5 ? q * 0.74 : 1 - (1 - q) * 0.74));
    // the body stops those that would fly on
    const d = 5 + randRange(0.075, 0.14, s.seed, 42, i) * (Math.cos(a) <= 0 ? 1 : i % 2 ? 0.1 : 0.36) * t * (1 - t / 1500);
    const x = p.x + 0.5 + Math.cos(a) * d;
    const y = p.y + 0.5 + Math.sin(a) * d * 0.72 + 0.0002 * t * t;
    const spin = (rand01(s.seed, 43, i) * 8 + (i % 2 ? 1 : -1) * Math.floor(t / 36)) * (TAU / 8);
    const long = randRange(1.8, 3.6, s.seed, 44, i);
    const [dx, dy] = [Math.cos(spin) * long, Math.sin(spin) * long];
    const o = crumbling(b, seg(t, 260 + i * 8, life), s.seed + i);
    inked(o, at(GLASS, L.dark), (q) => crystal(q, { x: x - dx, y: y - dy }, { x: x + dx, y: y + dy }, 1.7, 0.35, at(GLASS, L.white), at(GLASS, L.bright), at(GLASS, L.dim)));
  }
  // the neck stays in one piece, with the cork in it
  const a = Math.floor(t / 40) * (TAU / 8) - 2.4;
  const x = p.x - 7 - 0.07 * t;
  const y = p.y - 2 - 0.075 * t + 0.0003 * t * t;
  const o = crumbling(b, seg(t, 290, life), s.seed + 20);
  inked(o, at(GLASS, L.shadow), (q) => {
    const end = { x: x + Math.cos(a) * 5, y: y + Math.sin(a) * 5 };
    capsule(q, x - Math.cos(a) * 4, y - Math.sin(a) * 4, end.x, end.y, 1.3, (_u, v) => at(GLASS, v < 0.5 ? L.white : L.bright));
    disc(q, end.x + Math.cos(a) * 1.6, end.y + Math.sin(a) * 1.6, 1.5, at(CORK, L.dim));
  });
}

function fizz(b: PixelTarget, s: CastSite, p: Point, t: number): void {
  const u = seg(t, 80, 440);
  if (u > 0 && u < 1) for (const q of PUFFS) {
    const r = q.r * outQuad(clamp01(u * 2.2));
    const x = p.x + 0.5 + q.x * lerp(0.7, 1.15, u);
    const y = p.y + 0.5 + q.y - 8 * u;
    // lit on top; eaten into holes that change all the time
    const o = crumbling(b, 0.12 + 0.88 * seg(u, 0.3, 1), s.seed + Math.floor(t / 64));
    disc(o, x, y, r, (_d, _x, py) => at(s.ramp, py < y - r * 0.5 ? L.bright : py < y + r * 0.1 ? L.body : L.dim));
  }
  // and fizzes: specks jump out of it
  for (let i = 0; i < 14; i++) {
    const v = (t - 100 - i * 21) / 110;
    if (v < 0 || v >= 1) continue;
    const x = Math.round(p.x + randRange(-18, 18, s.seed, 61, i) * (1 + 0.2 * v));
    const y = Math.round(p.y + randRange(-2, 9, s.seed, 62, i) - 9 * outQuad(v));
    b.put(x, y, at(s.ramp, v < 0.6 ? L.white : L.hot));
    if (v < 0.35) b.put(x, y + 1, at(s.ramp, L.hot));
  }
}

function bubbles(b: PixelTarget, s: CastSite, p: Point, t: number): void {
  for (const q of BUBBLES) {
    const u = (t - q.from) / q.ms;
    if (u < 0 || t > q.from + q.ms + 40) continue;
    const x = Math.round(p.x + q.x + Math.sin(u * 6 + q.x) * 1.2);
    const y = Math.round(p.y + q.y - 8 * Math.min(1, u));
    if (u < 1) {
      const r = Math.max(1, Math.round(q.r * clamp01(0.35 + u * 1.6)));
      disc(b, x + 0.5, y + 0.5, r - 0.4, at(s.ramp, L.dim));
      ring(b, x, y, r, at(s.ramp, L.hot));
      b.put(x - 1, y - 1, at(s.ramp, L.white));
    } else for (let k = 0; k < 5; k++) b.put(Math.round(x + Math.cos((k / 5) * TAU - 0.4) * (q.r + 2)), Math.round(y + Math.sin((k / 5) * TAU - 0.4) * (q.r + 2)), at(s.ramp, L.white));
  }
}

export const boilingFlask: CastLook = {
  name: 'boilingFlask',
  impactMs: FLASK_IMPACT_MS,
  otherRamps: [GLASS, CORK],

  unfold(target, s, t, motionMs, charge) {
    const c = charge ? charging(s.windowMs, t) : 0;
    const w = writing(s.windowMs, t, 0, FIGURE_DONE);
    star(target, s, { grown: t >= 0 ? Math.max(0.03, w) : 0, motionMs, glow: c > 0 ? 0.15 + 0.95 * c : 0 });
    signs(target, s, (from, to) => writing(s.windowMs, t, from, to), at(s.ramp, c > 0.5 ? L.white : L.hot));
    boil(target, s, clamp01(0.25 + 0.45 * w + 0.4 * c), motionMs);
  },

  release(target, s, u, motionMs) {
    if (u < HERO_FRACTION) {
      star(target, s, { grown: 1, motionMs, white: true });
      signs(target, s, () => 1, at(s.ramp, L.white));
      flask(target, s, s, 0, 0, 1);
      return;
    }
    const k = seg(u, HERO_FRACTION, 1);
    // the vapour goes back into the flask as it leaves the hand; the signs fade where they are
    if (k < 0.7) signs(crumbling(target, k / 0.7, s.seed), s, () => 1, at(s.ramp, L.bright));
    if (k < 0.92) star(target, s, { grown: 1, motionMs, pull: k });
    flask(target, s, s, k < 0.8 ? 0 : 1, u * 96, 1 - k); // late: the falling neck passes close to his face
  },

  flight(target, s, f, tf) {
    wake(target, s, f, tf);
    flask(target, s, trailPoint(f, tf, 0)!, turnAt(tf), tf);
  },

  missile(target, s, p, tf) {
    flask(target, s, p, turnAt(tf), tf);
  },

  impact(target, s, p, velocity, t) {
    const b = own(target, p.x, s.dir);
    fizz(b, s, p, t);
    if (t >= 24) splash(b, s, p, t);
    bubbles(b, s, p, t);
    const flash = seg(t, 0, 95);
    if (flash < 1) {
      const spikes = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * TAU + 0.3 * rand01(s.seed, 51, i), r: lerp(i % 2 ? 17 : 12, 6, flash) }));
      burst(crumbling(b, seg(t, 45, 95) * 0.8, s.seed), p.x + 0.5, p.y + 0.5, spikes, lerp(8, 3, flash), (q) => at(s.ramp, t < 33 || q < 0.55 ? L.white : L.hot));
    }
    if (t >= 24) shards(b, s, p, t);
    if (t < 33) whiteSmear(target, s.ramp, p, velocity, 6, (o, q) => flask(flat(o, at(s.ramp, L.white)), s, q, 2, 0));
  },
};
