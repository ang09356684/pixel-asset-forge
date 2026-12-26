/**
 * dancer: a silk ribbon that follows her turn. It rises round her whole body from the hem to the shoulders, goes on turning with her, and at `hit`
 * its upper end comes out from behind her shoulder, along the arm she flings out, past the hand and to the target, the rest after it. There it winds
 * round the target, is pulled tight, and ties itself into a bow with a golden knot.
 *
 * The emitters of the drawings: until `hit` the middle of her body, which is what the ribbon is wound round; from `hit` on her hand, as with
 * everybody. BODY is where the middle of her body is from the hand she flings out.
 * The ribbon is one piece on one line: every place on it (1 = the end that flies ahead, 0 = the last one) is wound round her until it leaves, on
 * the way after that, and round the target when it has arrived.
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS, type Packed, type Ramp } from '../../color';
import { TAU, clamp01, lerp, outBack, outCubic, seg } from '../../ease';
import { randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { crumbling, flat, inked } from '../enemy/brush';
import { HERO_FRACTION } from '../magicCircle';
import { flightPoint, type FlightPath } from '../orb';
import { RELEASE_MS } from '../spellCast';

const WIDE = 4.4;
const TWISTS = 5.5;
const ARC = -7;
/** its last end leaves this long after the first */
const RUN_MS = 190;
/** from the hand she flings out back to the middle of her body, and how long the first end takes from her shoulder to the hand */
const BODY = { x: -26, y: 14 };
const LINK_MS = 60;
/** round her: how many turns, where the upper end is (radians, 0 = to her front, a quarter = towards the viewer), how wide, how fast it turns with her */
const TURNS = 1.5;
const UPPER = 2 * TAU - 0.9;
const [WINDS_X, WINDS_Y] = [20, 4.5];
const TURN_SPEED = 0.012;
const TURNING_MS = 150;
/** on the target it is pulled in faster than it flew; then the bow */
const PULL = 2.4;
const TIED_MS = RUN_MS / PULL;
const BOW_MS = 390;

type Path = (v: number) => Point;
interface Strip {
  /** the part of the path that is drawn */
  from?: number;
  to?: number;
  wide?: number;
  /** half turns about its own length, and where they begin */
  twists: number;
  roll?: number;
  /** how quickly the far end widens */
  taper?: number;
  /** a gleam at this place */
  lit?: number;
  /** how much of its width is seen at this place, 0..1 */
  girth?: (v: number) => number;
  /** what is behind her is not drawn */
  hidden?: (v: number, p: Point) => boolean;
}

/** A strip of silk along a path: bright on its face, deep on its back; where it crosses itself the later part lies on top with a dark edge. */
function silk(target: PixelTarget, ramp: Ramp, path: Path, o: Strip): void {
  const { from = 0, to = 1, wide = WIDE, roll = 0, taper = 12, lit = -9 } = o;
  if (to - from < 0.01) return;
  let length = 0;
  for (let i = 0; i < 32; i++) {
    const [a, b] = [path(from + ((to - from) * i) / 32), path(from + ((to - from) * (i + 1)) / 32)];
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const n = Math.ceil(length * 2.4) + 8;
  const K = 4096;
  const cells = new Map<number, { v: number; c: Packed }>();
  for (let i = 0; i <= n; i++) {
    const v = lerp(from, to, i / n);
    const [p, q] = [path(v), path(v + 0.004)];
    if (o.hidden?.(v, p)) continue;
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const [nx, ny] = [-(q.y - p.y) / len, (q.x - p.x) / len];
    const turn = Math.cos(v * o.twists * Math.PI + roll);
    const end = Math.min(1, (to - v) * taper + 0.12, (v - from) * 14 + 0.25);
    const half = Math.max(0.55, (wide / 2) * (0.35 + 0.65 * Math.abs(turn)) * end * (o.girth?.(v) ?? 1));
    for (let d = -half - 1; d <= half + 1; d += 0.45) {
      const key = (Math.floor(p.y + ny * d) + K / 2) * K + Math.floor(p.x + nx * d) + K / 2;
      if (Math.abs(d) > half) {
        const below = cells.get(key);
        if (below && v - below.v > 0.07) cells.set(key, { v, c: at(ramp, L.dark) });
        continue;
      }
      const s = d / half;
      const gleam = Math.abs(v - lit + s * 0.02) < 0.014; // a slanting streak: straight across, it is a white block
      const face = s < -0.45 ? L.white : s < 0.45 ? L.hot : L.bright;
      cells.set(key, { v, c: at(ramp, gleam ? L.white : turn > 0 ? face : s < 0 ? L.body : L.dim) });
    }
  }
  inked(target, at(ramp, L.shadow), (b) => {
    for (const [key, { c }] of cells) b.put((key % K) - K / 2, Math.floor(key / K) - K / 2, c);
  });
}

/** How far round her a place on the wound ribbon is (radians). `phase` = how far it still has to turn with her. */
const angleOf = (v: number, phase: number) => UPPER - (1 - v) * TURNS * TAU + phase;
/** Wound round her, from the hem (0) to the shoulders (1). */
const wound = (s: CastSite, phase: number, tight = 0): Path => (v) => {
  const a = angleOf(v, phase);
  return { x: s.x + 0.5 + s.dir * (WINDS_X - 3 * tight) * Math.cos(a), y: s.y + 0.5 + lerp(14, -12, v) + WINDS_Y * Math.sin(a) };
};
/** Half of her width at that height: trunk and upper arms, then the skirt, which opens downwards. */
const bodyHalf = (dy: number) => (dy < -8 ? 13 : dy < 3 ? 9 : 9 + (dy - 3) * 1.1);
const behindHer = (s: CastSite, phase: number) => (v: number, p: Point) => Math.sin(angleOf(v, phase)) < 0 && Math.abs(p.x - s.x) < bodyHalf(p.y - s.y);
/** Seen from its edge at her sides and thin behind her; in front of her it runs out in a point, its lowest end too: cut straight, it is a plank. */
const girthAt = (v: number, phase: number) => {
  const [front, side] = [Math.sin(angleOf(v, phase)), Math.cos(angleOf(v, phase))];
  return lerp(0.12, 1, clamp01(side < 0 ? 0.5 + front : front < 0 ? 0 : 2.2 * (1 - side)) * clamp01(0.1 + 6 * v));
};
/** Once it is round her it turns with her, and has come round when she lets go; for a late hit it goes on turning. */
const phaseAt = (s: CastSite, motionMs: number) => TURN_SPEED * Math.max(-TURNING_MS, motionMs - s.windowMs);

/** The middle of her body, seen from the hand. */
const bodyOf = (s: CastSite): CastSite => ({ ...s, x: s.x + s.dir * BODY.x, y: s.y + BODY.y });

/** The ribbon `t` ms after its first end has left her shoulder; the site is her hand. `f` null = it has not passed the hand yet. `to` = what is after this is on the target already. */
function running(target: PixelTarget, s: CastSite, f: FlightPath | null, t: number, to = 1): void {
  const body = bodyOf(s);
  const held = wound(body, 0, clamp01(t / LINK_MS));
  const out = held(1);
  const gone = (v: number) => t - (1 - v) * RUN_MS;
  const path: Path = (v) => {
    const g = gone(v);
    if (g <= 0) return held(clamp01(1 + g / RUN_MS));
    if (g < LINK_MS || !f) {
      const u = Math.min(1, g / LINK_MS);
      return { x: lerp(out.x, s.x + 0.5, u), y: lerp(out.y, s.y + 0.5, u) + 3 * Math.sin(u * Math.PI) };
    }
    const flown = g - LINK_MS;
    const p = flightPoint(f, Math.min(flown, f.durationMs));
    const wave = 6 * Math.sin(((1 - v) * RUN_MS) / 17 + t / 40) * clamp01(Math.min(((1 - v) * RUN_MS) / 40, flown / 30, (f.durationMs - flown) / 30 + (to < 1 ? 0 : 1)));
    return { x: p.x + 0.5, y: p.y + 0.5 + wave };
  };
  const behind = behindHer(body, 0);
  const girth = (v: number) => (gone(v) <= 0 ? girthAt(clamp01(1 + gone(v) / RUN_MS), 0) : lerp(girthAt(1, 0), 1, clamp01(gone(v) / LINK_MS)));
  silk(target, s.ramp, path, { to, twists: TWISTS, roll: t / 90, girth, hidden: (v, p) => gone(v) <= 0 && behind(clamp01(1 + gone(v) / RUN_MS), p) });
}

/** Two loops, two ends, a golden knot in the middle. `open` 0..1 (and a little over). */
function bow(target: PixelTarget, ramp: Ramp, p: Point, open: number, sway: number): void {
  const [cx, cy] = [p.x + 0.5, p.y + 0.5];
  for (const k of [-1, 1] as const) {
    silk(target, ramp, (v) => ({ x: cx + k * (1 + 11 * v * open + 2 * Math.sin(v * 5 + sway)), y: cy + 1 + 15 * v * open }), { wide: 4.5, twists: 1.2, roll: k > 0 ? 0 : 2.4, taper: 30 });
    const loop: Path = (v) => {
      const a = v * TAU;
      return { x: cx + k * open * 8 * (1 - Math.cos(a)), y: cy - open * (7.5 * Math.sin(a) + 1.75 * (1 - Math.cos(a))) };
    };
    silk(target, ramp, loop, { wide: 5.5, twists: 1, roll: 0.3, taper: 40 });
  }
  inked(target, at(ramp, L.shadow), (b) => {
    for (let y = -2; y <= 2; y++) {
      for (let x = -2; x <= 2; x++) if (Math.abs(x) + Math.abs(y) < 4) b.put(p.x + x, p.y + y, at(RAMPS.holy, x + y < -1 ? L.white : x + y < 2 ? L.bright : L.body));
    }
  });
}

export const silkRibbon: CastLook = {
  name: 'silk-ribbon',
  impactMs: BOW_MS,
  arc: ARC,
  otherRamps: [RAMPS.holy],

  unfold(target, s, t, motionMs, charge) {
    const c = charge ? charging(s.windowMs, t) : 0;
    const phase = phaseAt(s, motionMs);
    // twice a gleam runs up from the hem to the end that will fly
    silk(target, s.ramp, wound(s, phase), { to: Math.max(0.05, writing(s.windowMs, t, 0, FIGURE_DONE)), twists: TWISTS, lit: c > 0 && c < 1 ? (c * 2.4) % 1.2 : -9, girth: (v) => girthAt(v, phase), hidden: behindHer(s, phase) });
  },

  release(target, s, u, motionMs) {
    if (u >= HERO_FRACTION) return running(target, s, null, LINK_MS * seg(u, HERO_FRACTION, 1));
    const [body, phase] = [bodyOf(s), phaseAt(s, motionMs)];
    silk(flat(target, at(s.ramp, L.white)), s.ramp, wound(body, phase), { twists: TWISTS, girth: (v) => girthAt(v, phase), hidden: behindHer(body, phase) });
  },

  flight(target, s, f, tFlight) {
    running(target, s, f, LINK_MS + tFlight);
  },

  missile(target, s, p, tFlight) {
    const path: Path = (v) => ({ x: p.x + 0.5 - s.dir * (1 - v) * RUN_MS * 0.22, y: p.y + 0.5 + 6 * Math.sin(((1 - v) * RUN_MS) / 17 + tFlight / 40) * Math.min(1, ((1 - v) * RUN_MS) / 40) });
    silk(target, s.ramp, path, { twists: TWISTS, roll: tFlight / 90 });
  },

  impact(target, s, p, _velocity, t) {
    const out = crumbling(target, seg(t, 270, BOW_MS), s.seed);
    if (t < TIED_MS) {
      const u = t / TIED_MS;
      const r = lerp(19, 8, u);
      if (s.shotMs !== undefined) {
        const way: FlightPath = { from: { x: s.x, y: s.y }, to: () => p, durationMs: Math.max(1, s.shotMs - t - RELEASE_MS), arc: ARC };
        running(target, s, way, LINK_MS + way.durationMs + t * PULL, Math.min(0.99, 1 - u));
      }
      const round: Path = (v) => {
        const a = v * 1.75 * TAU + t / 30;
        return { x: p.x + 0.5 + r * Math.cos(a), y: p.y - 7.5 + 16 * v + 6.5 * Math.sin(a) };
      };
      silk(t < 26 ? flat(out, at(s.ramp, L.white)) : out, s.ramp, round, { wide: 4, twists: 4, taper: 9 });
      if (t < 26) for (let y = -1; y <= 1; y++) for (let x = -2; x <= 2; x++) target.put(p.x + x, p.y + y, at(s.ramp, L.white));
      return;
    }
    const age = t - TIED_MS;
    bow(age < 18 ? flat(out, at(s.ramp, L.white)) : out, s.ramp, { x: p.x, y: p.y - 2 }, outBack(clamp01((age + 14) / 70), 2), t / 90);
    if (age > 230) return;
    for (let i = 0; i < 7; i++) {
      const a = randRange(0, TAU, s.seed, i);
      const r = 15 + 12 * outCubic(age / 230);
      const [x, y] = [Math.round(p.x + r * Math.cos(a)), Math.round(p.y + r * 0.8 * Math.sin(a) + age * 0.02)];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]] as const) target.put(x + dx, y + dy, at(s.ramp, age < 120 ? L.hot : L.bright));
    }
  },
};
