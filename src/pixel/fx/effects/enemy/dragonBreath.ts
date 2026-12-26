/**
 * abyssal_dragon: a breath of abyssal fire, not a ball. While it draws breath, sparks are sucked into the open jaws and the fire
 * comes up in its throat; then a cone of violet fire with a pink-hot heart rolls out of the mouth, reaches the player exactly at
 * the impact, blows over the body and leaves the legs burning. No circle, no skull, no blade.
 *
 * The cone hangs from the mouth (`site`), so it needs to know how long the mouth stays open after `hit`: the length of the
 * sprite's release frame. After that its tail leaves the mouth and follows the rest. Its upper edge runs flat and its lower
 * edge spreads: it aims at the chest and leaves the face free.
 */
import type { PixelTarget } from '../../buffer';
import { at, L, type Packed } from '../../color';
import { clamp01, inQuad, lerp, outBack, outQuad, seg, smoothstep } from '../../ease';
import { capsule } from '../../raster';
import { noise2, rand01, randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { HERO_FRACTION } from '../magicCircle';
import { flat, inked } from './brush';

export const BREATH_IMPACT_MS = 540;
const RELEASE_MS = 96;
const BEAT_MS = 34;
/** the fire starts in the throat, this far behind and above the emitter at the front of the jaws */
const THROAT = { back: 7, up: 3 };
const TO_LIPS = Math.hypot(THROAT.back, THROAT.up);
/**
 * length of the fire from the throat: the finished charge, and when the flight begins. On a 360 px phone the skull on the
 * necromancer's staff begins 7 px in front of the emitter, so the charge ends just outside the jaws.
 */
const CHARGED = 10;
const LEAD = 26;
/** the release does not know the target yet: from the dragon's throat the chest is always about this far down */
const SLOPE = 0.45;
/** the axis aims this far below the chest: the upper edge of the fire touches the chest, the face stays free */
const LOW = 6;
/** speed of the fire inside the cone and of its tail, px / ms */
const FLOW = 0.3;
const TAIL_SPEED = 0.33;
/** how far the fire blows past the chest */
const PAST = 13;

const rim = (s: CastSite): Packed => at(s.ramp, L.shadow);
const below = (p: Point): Point => ({ x: p.x, y: p.y + LOW });
const throat = (s: CastSite, p: Point = s): Point => ({ x: p.x - s.dir * THROAT.back, y: p.y - THROAT.up });

/** How hot a pixel of fire is (0 … 1.3) → its colour; the edge steps down the ramp, it never fades. */
function heat(s: CastSite, v: number): Packed {
  return at(s.ramp, v > 1.04 ? L.white : v > 0.86 ? L.hot : v > 0.6 ? L.bright : v > 0.32 ? L.body : v > 0.12 ? L.dim : L.dark);
}

interface Cone {
  /** px along the line from → to */
  tail?: number;
  head: number;
  /** ms, drives the streaks */
  T: number;
  power?: number;
  /** added to the heat everywhere */
  hot?: number;
}

function cone(target: PixelTarget, s: CastSite, from: Point, to: Point, { tail = 0, head, T, power = 1, hot = 0 }: Cone): void {
  if (head - tail < 2) return;
  const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const ux = (to.x - from.x) / len;
  const uy = (to.y - from.y) / len;
  const beat = Math.floor(T / BEAT_MS);
  const flow = beat * BEAT_MS * FLOW;
  const round = Math.min(10, head * 0.55);
  const end = { x: from.x + ux * (head + 4), y: from.y + uy * (head + 4) };
  inked(target, rim(s), (b) => {
    for (let y = Math.floor(Math.min(from.y, end.y) - 18); y <= Math.max(from.y, end.y) + 22; y++) {
      for (let x = Math.floor(Math.min(from.x, end.x) - 8); x <= Math.max(from.x, end.x) + 8; x++) {
        const rx = x - from.x;
        const ry = y - from.y;
        const a = rx * ux + ry * uy;
        const c = s.dir * (rx * uy - ry * ux); // > 0 above the axis
        if (a < Math.max(-1, tail)) continue;
        // long streaks that run with the fire, and licks along both edges
        const n = 0.62 * noise2((a - flow) * 0.11, c * 0.36 + 40, s.seed) + 0.38 * noise2((a - flow * 1.3) * 0.26, c * 0.7 + 90, s.seed + 3);
        const lick = noise2((a - flow * 1.1) * 0.17, c > 0 ? 7 : 19, s.seed + 13);
        let w = (c > 0 ? 1.8 + 0.07 * a + 0.05 * a * lick : 1.8 + 0.13 * a + 0.14 * a * lick) * power;
        // the rolling front, the ragged tail
        const front = head + 7 * (noise2(c * 0.28, beat * 0.45, s.seed + 9) - 0.6) - a;
        if (front < 0) continue;
        if (front < round) w *= Math.sqrt(1 - (1 - front / round) ** 2) * 1.08;
        if (tail > 0) w *= smoothstep((a - tail) / 20);
        if (w < 0.8) continue;
        const v = 1.2 - (Math.abs(c) / w) ** 1.6 + (n - 0.5) * 1.25 - 0.004 * a + hot - (tail > 0 ? 0.4 * (1 - clamp01((a - tail) / 24)) : 0);
        if (v > 0) b.put(x, y, heat(s, v));
      }
    }
  });
}

/**
 * Sparks drawn into the jaws, each on its own curve, half of them down past the snout and half up past the chin: straight
 * ahead stays empty (on a small screen a staff is there), and so does the dragon's own face. on(k) 0..1 = how much of
 * spark k is there.
 */
const SPARKS = 10;
const SPARK_FROM = 14;
function inhale(target: PixelTarget, s: CastSite, on: (k: number) => number, motionMs: number, pull = 0): void {
  for (let k = 0; k < SPARKS; k++) {
    const g = on(k);
    if (g <= 0) continue;
    const period = 250 + 70 * rand01(s.seed, 51, k);
    const q = (motionMs / period + k * 0.381) % 1;
    const side = k % 2 ? 1 : -1; // 1 = from below
    // 0 = straight ahead, a quarter turn = straight up or down
    const v = ((k * 3) % SPARKS) / (SPARKS - 1);
    const a0 = side === 1 ? lerp(1.2, 1.9, v) : -lerp(0.85, 1.25, v);
    const where = (u: number): Point => {
      const e = clamp01(u + pull);
      const r = lerp(SPARK_FROM, 1, 0.45 * e + 0.55 * inQuad(e));
      const a = a0 + side * 0.3 * (1 - e);
      return { x: s.x + 0.5 + s.dir * Math.cos(a) * r, y: s.y + 0.5 + Math.sin(a) * r };
    };
    const [p, back] = [where(q), where(Math.max(0, q - 0.42 * g))];
    capsule(target, back.x, back.y, p.x, p.y, (u) => 0.5 + 0.75 * u * (0.3 + 0.7 * q), (u) => at(s.ramp, u > 0.75 ? (q > 0.35 ? L.white : L.hot) : u > 0.4 ? L.bright : L.body));
  }
}

/** Fire standing on the player's legs: jagged columns that rise and sink. size 0..1, cool > 0 burns it out. */
function blaze(target: PixelTarget, s: CastSite, p: Point, size: number, cool: number, t: number): void {
  if (size <= 0.05) return;
  const beat = Math.floor(t / 50);
  inked(target, rim(s), (b) => {
    for (let x = -16; x <= 16; x++) {
      const m = 1 - (x / 17) ** 2;
      const tall = 27 * Math.sqrt(m) * size * (0.35 + 0.95 * noise2(x * 0.27 + 50, beat * 0.6, s.seed + 31));
      const root = Math.round(p.y + 35 - 7 * (x / 17) ** 2);
      for (let up = 0; up < tall; up++) {
        const n = noise2(x * 0.4, (up - beat * 2.5) * 0.22 + 100, s.seed + 33);
        // hottest a little above the ground
        const v = 1.1 - Math.abs(up / tall - 0.18) * 1.15 - 0.45 * (x / 17) ** 2 + (n - 0.5) * 1.1 - cool;
        if (v > 0) b.put(p.x + x, root - up, heat(s, v));
      }
    }
  });
}

/** Sparks flung on by the blow and carried up. */
function cinders(target: PixelTarget, s: CastSite, p: Point, t: number): void {
  for (let i = 0; i < 14; i++) {
    const born = randRange(0, 240, s.seed, 74, i);
    const q = (t - born) / randRange(180, 290, s.seed, 75, i);
    if (q < 0 || q >= 1) continue;
    const x = Math.round(p.x + randRange(-15, 14, s.seed, 76, i) + s.dir * 5 * q);
    const y = Math.round(p.y + randRange(8, 28, s.seed, 77, i) - 12 * outQuad(q));
    target.put(x, y, at(s.ramp, q < 0.4 ? L.hot : q < 0.7 ? L.bright : L.body));
    if (q < 0.5) target.put(x, y + 1, at(s.ramp, L.body));
  }
}

/** @param mouthOpenMs how long the sprite's mouth stays open from `hit` on (its release frame) */
export function breathOf(mouthOpenMs: number): CastLook {
  const tailAt = (T: number) => Math.max(0, (T - mouthOpenMs + 16) * TAIL_SPEED);
  const ahead = (s: CastSite): Point => ({ x: s.x + s.dir * 100, y: s.y + 100 * SLOPE });
  return {
    name: 'dragon breath',
    impactMs: BREATH_IMPACT_MS,

    unfold(target, s, t, motionMs, charge) {
      const c = charge ? charging(s.windowMs, t) : 0;
      if (c < 1) inhale(target, s, (k) => writing(s.windowMs, t, 0.05 * k, Math.min(FIGURE_DONE, 0.25 + 0.07 * k)) * (1 - 0.6 * c), motionMs, 0.8 * c);
      // the fire comes up from the throat, flickers out between the teeth, is held back, then goes white
      const up = outQuad(writing(s.windowMs, t, 0, FIGURE_DONE));
      const flick = 1.5 * up * (Math.floor(motionMs / 50) % 2);
      cone(target, s, throat(s), ahead(s), { head: lerp(5, CHARGED, up) + flick * (1 - c) - 3 * c, T: motionMs, power: lerp(0.9, 1.25, up) + 0.15 * c, hot: 0.4 * c });
    },

    release(target, s, u, motionMs) {
      const T = u * RELEASE_MS;
      const head = lerp(CHARGED - 2, LEAD, seg(u, 0.08, 1));
      const white = u < HERO_FRACTION;
      cone(white ? flat(target, at(s.ramp, L.white)) : target, s, throat(s), ahead(s), { head, T: white ? motionMs : T, power: 1.25 - 0.2 * u, hot: 0.4 * (1 - u) });
    },

    flight(target, s, f, tf) {
      const T = RELEASE_MS + tf;
      const from = throat(s, f.from);
      const aim = below(f.to(tf));
      const len = Math.hypot(aim.x - from.x, aim.y - from.y);
      // turns from the general direction of the release to the real one
      const guess = { x: aim.x, y: from.y + Math.abs(aim.x - from.x) * SLOPE };
      const to = { x: aim.x, y: lerp(guess.y, aim.y, smoothstep(tf / 70)) };
      cone(target, s, from, to, { tail: tailAt(T), head: lerp(LEAD, len + 4, clamp01(tf / f.durationMs)), T, power: 1.05 });
    },

    missile(target, s, p, tf) {
      const from = throat(s);
      const to = below(p);
      const len = Math.hypot(to.x - from.x, to.y - from.y);
      cone(target, s, from, to, { tail: Math.min(tailAt(RELEASE_MS + tf), len * 0.6), head: Math.max(len, TO_LIPS) + 8, T: RELEASE_MS + tf, power: 1.05 });
    },

    impact(target, s, p, velocity, t) {
      const from = throat(s);
      const to = below(p);
      const len = Math.hypot(to.x - from.x, to.y - from.y);
      // how long the flight was: along the straight line its easing ends at 1.6 times its mean speed (flightEase)
      const [dx, dy] = [p.x - s.x, p.y - s.y];
      const flightMs = (1.6 * (dx * dx + dy * dy)) / Math.max(0.01, dx * velocity.x + dy * velocity.y);
      const T = RELEASE_MS + flightMs + t;
      /** t at which the tail has reached the chest: from then on only the legs burn */
      const through = Math.max(60, len / TAIL_SPEED - 16 + mouthOpenMs - RELEASE_MS - flightMs);
      const out = seg(t, through, Math.min(BREATH_IMPACT_MS, through + 210));
      blaze(target, s, p, outBack(seg(t, 30, 150), 1.2) * (1 - 0.45 * out), 1.15 * out ** 1.3, t);
      cone(target, s, from, to, { tail: tailAt(T), head: len + lerp(4, PAST, outQuad(seg(t, 0, 90))), T, power: 1.05 });
      cinders(target, s, p, t);
    },
  };
}

/**
 * How long the release frame of the sprite has to last: the breath reaches the player about 260 ms after `hit` and has to
 * hang from an open mouth a little longer than that.
 */
export const MOUTH_OPEN_MS = 360;
export const dragonBreath = breathOf(MOUTH_OPEN_MS);
