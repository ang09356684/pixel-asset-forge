/**
 * rogue: the theft. A knife turns in her fingers and becomes three; she throws them one after another, each on a thin cord, and they strike high,
 * middle and low. The low one goes through the purse on the enemy's belt: she pulls, the cords snap straight, and knives and purse come home to
 * her fist while the coins jump out. A few of those follow the purse.
 * When she has begun the next attack before that pull (quick answers: 140 ms after the throw, the knives are still in the air), she has let go of the
 * cords: their ends whip along behind the knives, and the purse bursts where it hangs.
 * On the confirm screen there is nobody (`site.nobody`): the knives fly out of the picture, come back on their cords, and she puts them away.
 *
 * Everything is drawn as seen from her finger tips at the throw (`site`), x forwards and y down, and mirrored for a caster that faces left.
 * The pull is the drawing `yank` of her attack: it begins YANK_AFTER_MS after the first knife has struck (attackStyle.ts, yankAt).
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS, type Packed } from '../../color';
import { TAU, clamp01, inOutSine, lerp, outBack, outQuad, seg } from '../../ease';
import { randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { burst, crumbling, flat, glyph, inked } from '../enemy/brush';
import { RELEASE_MS } from '../spellCast';

const CORD = RAMPS.blood;
const GOLD = RAMPS.holy;
const LEATHER = RAMPS.mane;

const LEN = 15;
/** a knife turns about a point this far from its pommel */
const GRIP = 4;
/** in the order in which they leave: middle, high, low */
const KNIVES = [0, 1, 2] as const;
type Knife = (typeof KNIVES)[number];
const LATE_MS = [0, 30, 60] as const;
/** where the points end, from the chest; how far the way bulges upwards; how the three are spread in her hand (1 = one step) */
const ENDS = [{ x: 2, y: 0 }, { x: 4, y: -10 }, { x: 3, y: 10 }] as const;
const BULGE = [3, 13, -9] as const;
const SPREAD = [0, -1, 1] as const;

/** ms from the first strike: she pulls; the cords are straight; the purse is in her fist; it is put away */
export const YANK_AFTER_MS = 100;
const TORN_MS = YANK_AFTER_MS + 24;
const HOME_MS = TORN_MS + 116;
const AWAY_MS = HOME_MS + 130;
const THEFT_MS = 440;
/** an enemy that this blow fells: everything breaks up in this time after his fall (killingBlow.ts wants it gone after 280); so the purse comes home sooner */
const FELL_MS = [214, 276] as const;
const HOME_FELL_MS = HOME_MS - 34;

// Measured on her drawings, from the finger tips of `theft-throw`: the hand of `theft-swing-on`, the fist of `theft-yank`, the ground
const SWING: Point = { x: -30, y: 5 };
const FIST: Point = { x: -39, y: 7 };
const GROUND = 54;
/** the last part of the window: she springs, the hand comes round from the hip */
const SPRING_MS = 60;
const SWING_ON_MS = 50;

/** x forwards, y down, from the site */
const local = (target: PixelTarget, s: CastSite): PixelTarget => ({ put: (x, y, c) => target.put(s.x + s.dir * Math.floor(x), s.y + Math.floor(y), c) });
const seen = (s: CastSite, p: Point): Point => ({ x: (p.x - s.x) * s.dir, y: p.y - s.y });
const mix = (a: Point, b: Point, u: number): Point => ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) });

/** One knife from its pommel p on, pointing at angle a; `out` 0..1 = how much of it is seen, `glint` 0..1 = a light on the blade. */
function knife(target: PixelTarget, s: CastSite, p: Point, a: number, out = 1, glint = -9): void {
  const [c, d] = [Math.cos(a), Math.sin(a)];
  const up = c >= 0 ? 1 : -1; // the side of the blade that looks up is lit
  const color = (u: number, q: number): Packed | null => {
    if (u < 0.14) return Math.abs(q) <= 1.2 ? at(GOLD, q < 0 ? L.hot : L.body) : null; // the ring that holds the cord
    if (u < 0.38) return Math.abs(q) <= 0.8 ? at(CORD, Math.floor(u * LEN) % 2 ? L.bright : L.dim) : null;
    if (u < 0.45) return Math.abs(q) <= 2 ? at(s.ramp, q < 0 ? L.bright : L.dim) : null;
    const v = (u - 0.45) / 0.55;
    if (Math.abs(q) > Math.max(0.5, v < 0.35 ? 1.3 + 2.4 * v : 2.15 * (1 - (v - 0.35) / 0.65) ** 0.8)) return null;
    return at(s.ramp, Math.abs(v - glint) < 0.14 ? L.white : q < 0 ? L.hot : L.body); // one side in the light, one in the dark
  };
  const tip = { x: p.x + c * LEN, y: p.y + d * LEN };
  inked(target, at(s.ramp, L.shadow), (b) => {
    for (let y = Math.floor(Math.min(p.y, tip.y)) - 3; y <= Math.max(p.y, tip.y) + 3; y++) {
      for (let x = Math.floor(Math.min(p.x, tip.x)) - 3; x <= Math.max(p.x, tip.x) + 3; x++) {
        const [dx, dy] = [x + 0.5 - p.x, y + 0.5 - p.y];
        const u = (dx * c + dy * d) / LEN;
        const ink = u < 0 || u > out ? null : color(u, (-dx * d + dy * c) * up);
        if (ink !== null) b.put(x, y, ink);
      }
    }
  });
}
/** the same, held this far from its pommel */
const held = (target: PixelTarget, s: CastSite, hand: Point, a: number, out = 1, glint = -9, grip = GRIP) =>
  knife(target, s, { x: hand.x - grip * Math.cos(a), y: hand.y - grip * Math.sin(a) }, a, out, glint);
/** The three before they leave: the handles between her finger tips, the points forwards and apart. `back`: how far the hand still has to go. */
const READY = [{ x: 0, y: 0 }, { x: -3, y: -3 }, { x: -3, y: 3 }] as const;
const readyAt = (k: Knife) => SPREAD[k] * 0.4;
const ready = (target: PixelTarget, s: CastSite, k: Knife, back = 0, glint = -9) => knife(target, s, { x: READY[k].x - back, y: READY[k].y }, readyAt(k), 1, glint);

/** A cord one cell thick, twisted from two reds. sag: how far its middle hangs; wave: how far it still swings; light 0..1: a gleam that runs along it. */
function cord(target: PixelTarget, s: CastSite, a: Point, b: Point, sag: number, wave = 0, phase = 0, light = -9): void {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const n = Math.ceil(len * 1.3);
  for (let i = 0; i <= n; i++) {
    const v = i / n;
    const off = wave * Math.sin(TAU * 1.4 * v - phase) * Math.sin(Math.PI * v);
    const x = lerp(a.x, b.x, v) - ((b.y - a.y) / len) * off;
    const y = lerp(a.y, b.y, v) + ((b.x - a.x) / len) * off + sag * 4 * v * (1 - v);
    target.put(x + 0.5, y + 0.5, Math.abs(v - light) < 0.14 ? at(s.ramp, L.white) : at(CORD, (i >> 1) % 2 ? L.bright : L.body));
  }
}

const COINS: readonly (readonly string[])[] = [['.565.', '56654', '65543', '55443', '.433.'], ['.55', '654', '654', '543', '.43'], ['6', '5', '5', '4', '4'], ['.55', '654', '654', '543', '.43']];
const SMALL: readonly (readonly string[])[] = [['65', '54'], ['6', '4']];
const GILT: Readonly<Record<string, Packed>> = Object.fromEntries([...'0123456'].map((k) => [k, at(GOLD, Number(k))]));
/** a coin that turns over as it goes; `far` 0..1: near its end it is a glint only */
function coin(target: PixelTarget, p: Point, turn: number, far = 0): void {
  if (far > 0.75) return glyph(target, Math.floor(p.x), Math.floor(p.y), SMALL[Math.floor(turn) & 1], GILT);
  inked(target, at(GOLD, L.shadow), (b) => glyph(b, Math.floor(p.x), Math.floor(p.y), COINS[Math.floor(turn) & 3], GILT));
}

/** ways of the coins that jump out where the purse was torn off: they go up and to all sides, well apart from the first moment on */
const JUMPS = 9;

/** the purse: flared top, red string, a fat belly with a light on it. a–g leather, 0–6 cord */
const PURSE: readonly string[] = [
  '..dee.ffe...', '..cdfefeed..', '...cdeeed...', '....45543...', '...cdeeedc..', '..cdeffeedc.', '.cdefgfeeedc', '.cdeffeeeddc', '.cdeeeeeddcb', '.ccdeeeddccb', '..ccddddccb.', '...bccccbb..',
];
const BAG: Readonly<Record<string, Packed>> = Object.fromEntries([...[...'0123456'].map((k) => [k, at(CORD, Number(k))]), ...[...'abcdefg'].map((k, i) => [k, at(LEATHER, i)])]);
/** p: the string at its neck. swing: how many cells its bottom is off to the side */
function purse(target: PixelTarget, p: Point, swing: number, size = 1): void {
  inked(target, at(LEATHER, L.shadow), (b) => {
    const leaning: PixelTarget = { put: (x, y, c) => b.put(x + Math.round((swing * (y - Math.floor(p.y))) / 8), y, c) };
    glyph(leaning, Math.floor(p.x), Math.floor(p.y + 2.5 * size), PURSE, BAG, size);
  });
}

/** A flash: uneven spikes round p. */
function flash(target: PixelTarget, s: CastSite, p: Point, r: number, n: number, ramp = s.ramp, k = 0): void {
  const spikes = Array.from({ length: n }, (_, i) => ({ a: ((i + randRange(-0.2, 0.2, s.seed, k, i, 41)) * TAU) / n + 0.4, r: r * randRange(0.65, 1, s.seed, k, i, 42) }));
  burst(target, Math.floor(p.x), Math.floor(p.y), spikes, r * 0.3, (q) => at(ramp, q < 0.5 ? L.white : q < 0.8 ? L.hot : L.bright));
}

/** The point of knife k at `u` 0..1 of its way to a chest at P. */
function point(k: Knife, u: number, P: Point): Point {
  const far = clamp01(P.x / 70);
  return { x: lerp(READY[k].x + LEN * Math.cos(readyAt(k)), P.x + ENDS[k].x, u), y: lerp(READY[k].y + LEN * Math.sin(readyAt(k)), P.y + ENDS[k].y, u) - BULGE[k] * far * Math.sin(Math.PI * u) };
}
function heading(k: Knife, u: number, P: Point): number {
  const [a, b] = [point(k, Math.max(0, u - 0.04), P), point(k, Math.min(1, u + 0.04), P)];
  return Math.atan2(b.y - a.y, Math.max(0.01, b.x - a.x));
}
const pommelOf = (tip: Point, a: number): Point => ({ x: tip.x - LEN * Math.cos(a), y: tip.y - LEN * Math.sin(a) });

/** The free end of a cord she has let go `ms` ago, that ran from her hand to `tail`; `hang` 0..1: the knife is stuck and it falls. */
function freeEnd(tail: Point, a: number, ms: number, hang = 0): Point {
  const behind = { x: tail.x - 13 * Math.cos(a), y: tail.y - 13 * Math.sin(a) };
  return mix(mix({ x: 0, y: 0 }, behind, outQuad(clamp01(ms / 50))), { x: tail.x - 5, y: tail.y + 11 }, hang);
}

/** Those that have not struck yet, `ms` after the first one left her hand; every way takes D. */
function volley(target: PixelTarget, s: CastSite, P: Point, D: number, ms: number): void {
  for (const k of KNIVES) {
    const age = ms - LATE_MS[k];
    if (age >= D) continue;
    if (age < 0) {
      ready(target, s, k);
      continue;
    }
    const u = age / D;
    const a = heading(k, u, P);
    const tail = pommelOf(point(k, u, P), a);
    const wave = 4.5 * (1 - 0.6 * u) * (k === 1 ? -1 : 1);
    if (s.moved !== undefined) cord(target, s, freeEnd(tail, a, s.moved), tail, 0, wave * 0.6, age / 14 + k);
    else if (tail.x > 2) cord(target, s, { x: 0, y: 0 }, tail, 5 * u, wave, age / 22 + k);
    knife(target, s, tail, a, 1, (age / 80 + k * 0.3) % 1.5);
  }
}

/** In her hand they are held by the end, so that all of the blades and most of the handles are seen: at this angle, this far apart */
const HELD = 1;
const FAN = 0.7;
const fan = (k: Knife, a: number, open: number) => a + SPREAD[k] * FAN * open;
/** at her hip they stand up from the fist; there is nothing behind them but the scenery */
const HIP = -1.62;
const TURNS = 1.75;
/** the swing: the points come round in front of her, from below */
const LOW = 1.25;
const RISING = 0.62;
/** ms before cast_start: she has drawn it (`early`: only in the battle) */
const DRAWN_MS = 110;

/** One arc of light on the way of the points, from angle a (bright) back to a + len. */
function arcOfLight(target: PixelTarget, s: CastSite, hand: Point, r: number, a: number, len: number): void {
  const n = Math.ceil(Math.abs(len) * (r + 1) * 1.4);
  for (let i = 0; i <= n; i++) {
    const v = i / n;
    for (let w = 0; w < (v < 0.55 ? 2 : 1); w++) {
      target.put(hand.x + 0.5 + (r - w) * Math.cos(a + len * v), hand.y + 0.5 + (r - w) * Math.sin(a + len * v), at(s.ramp, v < 0.35 ? L.white : v < 0.7 ? L.hot : L.bright));
    }
  }
}

export const cutpurse: CastLook = {
  name: 'cutpurse',
  impactMs: THEFT_MS,
  arc: 0,
  early: true,
  otherRamps: [CORD, GOLD, LEATHER],

  unfold(screen, s, t, motionMs, charge) {
    const target = local(screen, s);
    const hand = { x: 1, y: 0 };
    const start = HIP - TAU * TURNS;
    if (t < 0) {
      const out = seg(t, -DRAWN_MS, -DRAWN_MS + 50);
      if (out > 0) held(target, s, hand, start, out, seg(t, -DRAWN_MS + 40, 0) * 1.6 - 0.3);
      return;
    }
    const w = writing(s.windowMs, t, 0, FIGURE_DONE);
    const spin = seg(w, s.leadMs ? 0 : 0.06, 0.64);
    if (spin < 1) {
      // one knife turns round her finger, with one arc of light behind its point
      const a = start + TAU * TURNS * (inOutSine(spin) * 0.45 + spin * 0.55);
      if (spin > 0) arcOfLight(target, s, hand, LEN - GRIP, a - 0.3, -1.5 * Math.min(1, spin * 5));
      held(target, s, hand, a, s.leadMs ? 1 : clamp01(0.5 + w * 9));
      return;
    }
    // it stops, and there are three
    const open = lerp(0.45, 1, outBack(seg(w, 0.64, 1), 1.3));
    const grip = lerp(GRIP, HELD, seg(w, 0.64, 0.8));
    const c = charge ? charging(s.windowMs, t) : 0;
    if (charge && t >= s.windowMs - SPRING_MS) {
      // her hand has come round from the hip
      const v = seg(t, s.windowMs - SPRING_MS, s.windowMs);
      const a = lerp(LOW, RISING, v);
      if (v < 0.75) arcOfLight(target, s, hand, LEN - HELD, a + FAN + 0.35, 0.95 * (1 - v));
      for (const k of [1, 2, 0] as const) held(target, s, hand, fan(k, a, 1), 1, -9, HELD);
      return;
    }
    const shiver = charge ? 0.04 * Math.sin(motionMs / 9) : 0;
    for (const k of [1, 2, 0] as const) {
      if (seg(w, 0.64, 1) <= 0 && k !== 0) continue;
      held(target, s, hand, fan(k, HIP, open) + shiver * (k + 1), 1, c > 0 ? c * 2.6 - (SPREAD[k] + 1) * 0.5 : -9, grip);
    }
  },

  release(screen, s, u) {
    const target = local(screen, s);
    const ms = u * RELEASE_MS;
    if (ms < SWING_ON_MS) {
      const v = ms / SWING_ON_MS;
      const hand = mix({ x: SWING.x + 1, y: SWING.y }, { x: SWING.x + 6, y: SWING.y }, v);
      for (const k of [1, 2, 0] as const) held(target, s, hand, fan(k, lerp(RISING, 0.3, v), lerp(1, 0.85, v)), 1, -9, HELD);
      return;
    }
    // the arm is out: they point at the enemy, well apart. Two lines of speed, clear of the blades
    const v = seg(ms, SWING_ON_MS, RELEASE_MS);
    if (v < 0.7) {
      for (const side of [-1, 1]) for (let x = -16 + 14 * v; x < -4 + 4 * v; x++) target.put(x, side * 12, at(s.ramp, x > -9 + 4 * v ? L.white : L.bright));
    }
    for (const k of [1, 2, 0] as const) ready(target, s, k, 3 * (1 - outQuad(v)), v * 1.4 - 0.2);
  },

  flight(screen, s, f, tFlight) {
    volley(local(screen, s), s, seen(s, f.to(Math.min(tFlight, f.durationMs))), f.durationMs, tFlight);
  },

  missile(screen, s, p, tFlight) {
    const D = 2 * tFlight + 1;
    volley(local(screen, s), s, { x: Math.max(30, 2 * (p.x - s.x) * s.dir), y: 2 * (p.y - s.y) }, D, tFlight);
  },

  impact(screen, s, p, _velocity, t) {
    const fell = s.fell ?? null;
    const gone = fell === null ? 0 : seg(t, fell + FELL_MS[0], fell + FELL_MS[1]);
    if (gone >= 1) return;
    const whole = local(screen, s);
    const target = crumbling(whole, gone, s.seed + 5);
    const last = fell !== null && fell >= 0 && fell < YANK_AFTER_MS;
    const homeMs = last ? HOME_FELL_MS : HOME_MS;
    const awayMs = last ? fell + FELL_MS[1] - 6 : AWAY_MS;
    const P = seen(s, p);
    // her next attack has begun. During the pull: what is on its way to her hurries, and nothing is held or caught any more. Before it: there is none
    const busy = s.moved ?? 0;
    /** the confirm screen: they are out of the picture, and come back as they went */
    const { nobody } = s;
    const loose = s.moved !== undefined && t - s.moved < YANK_AFTER_MS;
    const home = (late: number) => seg(t + busy * 1.5, TORN_MS, homeMs + late);
    const pulled = t >= YANK_AFTER_MS && !loose;
    const hand = pulled ? FIST : { x: 0, y: 0 };
    /** the purse hangs on his belt, on the point of the low knife */
    const belt = { x: P.x + ENDS[2].x, y: P.y + ENDS[2].y + 1 };

    // the others are still on their way
    if (t < LATE_MS[2]) volley(target, s, P, s.shotMs === undefined ? 200 : Math.max(1, s.shotMs - RELEASE_MS - t), t + (s.shotMs === undefined ? 200 : Math.max(1, s.shotMs - RELEASE_MS - t)));

    for (const k of KNIVES) {
      const age = t - LATE_MS[k];
      const back = loose ? 0 : home(k * 8 - 20);
      const spent = loose ? seg(t, TORN_MS, TORN_MS + 90) : 0;
      if (age < 0 || back >= 1 || spent >= 1) continue;
      const on = crumbling(target, spent, s.seed + k);
      const a0 = heading(k, 1, P);
      const tip = point(k, 1, P);
      const shake = age < 110 && !pulled ? 0.15 * Math.sin(age / 7) * (1 - age / 110) : 0;
      let tail = pommelOf(tip, a0 + shake);
      let a = a0 + shake;
      if (pulled) {
        const tug = seg(t, YANK_AFTER_MS, TORN_MS);
        const q = lerp(back, inOutSine(back), 0.5);
        const end = { x: FIST.x + 3, y: FIST.y + SPREAD[k] * 2 };
        tail = mix({ x: tail.x - 2 * tug, y: tail.y }, end, q);
        tail.y -= (4 + SPREAD[k] * -5) * Math.sin(Math.PI * q);
        a = lerp(a0, 0, Math.min(1, q * 3)) + 0.5 * Math.sin(q * 9 + k * 2) * Math.sin(Math.PI * q);
      }
      const settle = pulled ? 0 : 3 + 6 * (1 - Math.min(1, age / 90));
      if (loose) cord(on, s, freeEnd(tail, a0, busy, inOutSine(seg(age, 0, 90))), tail, 0, 2.5 * (1 - Math.min(1, age / 90)), age / 14);
      else cord(target, s, hand, tail, pulled ? 0 : settle, pulled ? 0 : 2.5 * (1 - Math.min(1, age / 90)), age / 18, pulled ? seg(t, YANK_AFTER_MS, YANK_AFTER_MS + 40) * 1.3 - 0.15 : -9);
      knife(on, s, tail, a, pulled && t >= TORN_MS ? 1 : 0.84, age < 26 ? 0.7 : pulled ? (t / 60) % 1.3 : -9);
      if (nobody) continue;
      // the first is the blow, in the step of the damage: its light is the largest
      if (age < 34) flash(target, s, tip, (k ? 6 : 13) - age / 9, k ? 6 : 7, s.ramp, k);
      if (age < 110) {
        const r = 4 + 11 * outQuad(age / 110);
        for (let j = 0; j < 4; j++) {
          const b = Math.PI + lerp(-1.3, 1.3, (j + randRange(0.15, 0.85, s.seed, k + 1, j, 7)) / 4); // well apart: two side by side would be an equals sign
          for (let e = 0; e < (age < 50 ? 3 : 2); e++) target.put(tip.x + Math.cos(b) * (r + e), tip.y + Math.sin(b) * (r + e), at(s.ramp, age < 60 ? L.white : L.hot));
        }
      }
    }

    if (nobody) {
      // she catches them, and puts them away
      for (const k of [1, 2, 0] as const) if (home(k * 8 - 20) >= 1 && t < AWAY_MS) held(target, s, { x: FIST.x + 1, y: FIST.y }, fan(k, -0.5, 0.8), 1, (t - HOME_MS) / 60 - SPREAD[k] * 0.3, HELD);
      return;
    }

    // the purse: struck, torn off, caught, put away
    const struck = t - LATE_MS[2];
    if (struck >= 0) {
      const q = home(0);
      if (loose && t >= TORN_MS) {
        const spent = seg(t, TORN_MS, TORN_MS + 50); // it bursts
        if (spent < 1) purse(crumbling(target, spent, s.seed + 8), belt, 0, 1 + 0.3 * spent);
      } else if (t < TORN_MS) purse(struck < 22 ? flat(target, at(GOLD, L.white)) : target, { x: belt.x - (loose ? 0 : 3) * seg(t, YANK_AFTER_MS, TORN_MS), y: belt.y }, 2 * Math.sin(struck / 9));
      else if (q < 1) {
        const e = lerp(q, inOutSine(q), 0.5);
        const now = mix(belt, { x: FIST.x + 2, y: FIST.y + 3 }, e);
        purse(target, { x: now.x, y: now.y - 13 * Math.sin(Math.PI * e) }, 6 * (1 - e) + 2 * Math.sin(t / 14));
      } else if (!busy && t < awayMs) {
        const [since, away] = [t - homeMs, seg(t, awayMs - 45, awayMs)];
        purse(last ? whole : target, { x: FIST.x + 2 - 13 * away, y: FIST.y + 3 + 2.5 * Math.abs(Math.sin(since / 22)) * (1 - since / 130) + 4 * away }, -3 * Math.sin(since / 20) * (1 - since / 130), 1 - 0.55 * away);
        if (since < 36) flash(target, s, { x: FIST.x + 1, y: FIST.y }, 9 - since / 8, 6, GOLD, 9);
      }
    }

    // the coins that jump out where it was torn off
    const torn = t - TORN_MS;
    if (torn < 0) return;
    if (torn < 44) flash(target, s, belt, 13 - torn / 6, 8, GOLD, 11);
    for (let i = 0; i < JUMPS + 4; i++) {
      const late = i < JUMPS ? i * 5 : 0;
      const spill = i >= JUMPS; // the last ones fall out on the way
      const born = spill ? ((i - JUMPS + 1) / 5.5) * (homeMs - TORN_MS) : late;
      const age = torn - born;
      const life = Math.min(THEFT_MS - 12 - TORN_MS - born, randRange(230, 310, s.seed, i, 1));
      if (age < 0 || age >= life || (spill && (loose || age < busy))) continue; // the purse has hurried on: it was not there any more to spill this one
      const u0 = born / (homeMs - TORN_MS);
      const from = spill ? { x: lerp(belt.x, FIST.x, u0), y: lerp(belt.y, FIST.y, u0) - 13 * Math.sin(Math.PI * u0) } : belt;
      const vx = spill ? randRange(-0.07, 0.03, s.seed, i, 2) : lerp(-0.28, 0.07, (((i * 4) % JUMPS) + randRange(0.2, 0.8, s.seed, i, 2)) / JUMPS);
      const vy = spill ? randRange(-0.05, 0, s.seed, i, 3) : -lerp(0.02, 0.25, (((i * 7 + 3) % JUMPS) + randRange(0.2, 0.8, s.seed, i, 3)) / JUMPS);
      const way = age + (spill ? 0 : 34); // they come out of the flash, not out of one point
      const y = from.y + vy * way + 0.00055 * way * way;
      coin(target, { x: from.x + vx * way, y: y > GROUND - 3 ? GROUND - 3 - 0.25 * Math.min(10, y - GROUND + 3) : y }, (age + i * 37) / 42, age / life);
    }
    // three of them follow the purse
    if (busy) return;
    for (let i = 0; i < 3; i++) {
      const q = seg(torn, 14 + i * 9, homeMs - TORN_MS + (last ? 8 + i * 12 : 26 + i * 26));
      const end = { x: FIST.x + 1, y: FIST.y - 1 };
      if (q > 0 && q < 1) {
        const now = mix(belt, end, lerp(q, q * q, 0.4));
        coin(target, { x: now.x, y: now.y - (20 + i * 6) * Math.sin(Math.PI * q) }, (torn + i * 50) / 36);
      }
    }
  },
};
