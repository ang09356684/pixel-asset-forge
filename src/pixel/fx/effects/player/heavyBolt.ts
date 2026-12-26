/**
 * ballista_engineer: the arms of the drawn crossbow light up and its string is wound back in four clicks, a lamp for each.
 * The loaded bolt of the charge is the one in the drawing. On the very frame of the hit a heavy bolt leaves from where that
 * one's point was: 36 px long, a barbed iron head as broad as a hand, gold bands, slab fins, a wave of air in front of it.
 * The target stops it: the head goes in, walls of air stand up behind, the shaft stays and quivers.
 *
 * Who draws what: the drawings of the aim and the shot have the bow with no string, so the string is drawn here for as long as
 * one of them is on the screen; the drawing of the aim has the bolt, the drawing of the shot has none.
 *
 * Pixel (site.x, site.y) is on the stock, in the middle of the bow (the emitter of the drawing). The arms and their tips below
 * are measured from the drawing of the aim, in cells from that pixel, for a crossbow that points right.
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS } from '../../color';
import { TAU, clamp01, lerp, outCubic, seg } from '../../ease';
import { arcBand, checker } from '../../raster';
import { randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { landedAt, muzzleAt, onAim, type GunShot } from '../gun';
import { flightPixel, type FlightPath } from '../orb';
import { burst, crumbling, facing, inked, stroke } from '../enemy/brush';

const [IRON, GOLD, WOOD] = [RAMPS.steel, RAMPS.brass, RAMPS.bristle];
export const BOLT_IMPACT_MS = 420;
/** slow enough to see how big it is; the kick is one cell, there is no room for more behind him (gun_kick.test.ts) */
export const HEAVY_BOW: GunShot = { releaseMs: 0, speed: 1.1, flightMs: [120, 260], lob: 0, kick: [[0, 1], [200, 0]] };

const own = (target: PixelTarget, x: number, dir: 1 | -1): PixelTarget => facing(target, x, dir === 1 ? -1 : 1);

// ─── the bolt ───────────────────────────────────────────────────────────────

const LONG = 36;
/** from the point of the flight forward to the tip: on leaving, where the tip of the drawn bolt was; on arriving, in the target */
const TIP_LOADED = 20;
const TIP_LANDED = 10;
/** how much of the bolt shows while it is still on the stock: as much as of the drawn one */
const ON_STOCK = 33;

/** The bolt with its tip on pixel `tip`, seen from the side; from/to: which part of it, px from the tip. slope: px down per px forward. */
function bolt(target: PixelTarget, tip: Point, slope: number, from: number, to: number): void {
  inked(target, at(IRON, L.shadow), (b) => {
    const put = (i: number, y: number, c: number) => i >= from && i < to && b.put(tip.x - i, Math.round(tip.y + y - slope * i), c);
    for (let i = 4; i < LONG; i++) for (let y = -1; y <= 1; y++) put(i, y, at(WOOD, y < 0 ? L.white : y ? L.body : L.bright));
    // two pairs of gold bands, the front pair thicker
    for (const [i, half] of [[13, 2], [14, 2], [15, 2], [24, 1], [25, 1]]) for (let y = -half; y <= half; y++) put(i, y, at(GOLD, y < 0 ? L.hot : y ? L.dim : L.bright));
    // fins: slabs, cut off at a slant in front, straight behind
    for (let y = 2; y <= 4; y++) {
      for (let i = 22 + y * 2; i < LONG - 1; i++) {
        put(i, -y, at(IRON, y === 4 ? L.hot : L.body));
        put(i, y, at(IRON, L.dim));
      }
    }
    // the head: a broad wedge with two barbs
    for (let i = 0; i <= 12; i++) {
      const half = i <= 11 ? Math.round(i * 0.46) : 5;
      for (let y = -half; y <= half; y++) if (i < 11 || Math.abs(y) > 2) put(i, y, at(IRON, y === 0 || y === -half ? L.white : y < 0 ? L.hot : y === half ? L.dim : L.body));
    }
  });
}

const slopeOf = (dx: number, dy: number): number => Math.max(-0.45, Math.min(0.45, dy / (Math.abs(dx) || 1)));
/** The bolt at point p of its way, `tip` px ahead of it. While it is still leaving the stock its rear stays short of the nut. */
function flying(target: PixelTarget, s: CastSite, p: Point, slope: number, tip: number): void {
  bolt(own(target, p.x, s.dir), { x: p.x + tip, y: p.y }, slope, 0, Math.min(LONG, ON_STOCK + Math.abs(p.x - s.x)));
}

/** Air pushed aside by the broad head, and two streaks behind the fins. */
function wake(b: PixelTarget, s: CastSite, tip: Point, slope: number, tFlight: number): void {
  for (let y = -9; y <= 9; y++) {
    const back = Math.round((y * y) / 5.5) - 3;
    const row = Math.round(tip.y + y - slope * back);
    b.put(tip.x - back, row, at(s.ramp, Math.abs(y) < 4 ? L.white : Math.abs(y) < 7 ? L.hot : L.bright));
    if (Math.abs(y) < 7) b.put(tip.x - back - 1, row, at(s.ramp, L.bright));
  }
  for (const y of [-3, 3]) {
    for (let i = LONG + 2; i < LONG + 2 + Math.min(14, tFlight / 6); i++) if (i < LONG + 8 || checker(i, y)) b.put(tip.x - i, Math.round(tip.y + y - slope * i), at(s.ramp, L.body));
  }
}

// ─── the bow ────────────────────────────────────────────────────────────────

/** the two arms in the drawing, from their tips to the stock */
const UPPER: readonly (readonly [number, number])[] = [[-4, -9], [-1, -8], [2, -7], [5, -5], [6, -3], [7, -1]];
const LOWER: readonly (readonly [number, number])[] = [[-7, 13], [-5, 11], [-2, 10], [1, 9], [4, 7], [5, 4]];
/** where the string is tied to them, and how far back its middle lies: slack, and wound up to the nock of the drawn bolt */
const TIES: readonly (readonly [number, number])[] = [[-5, -7], [-7, 13]];
const SLACK = -6;
const WOUND = -14;
/** the drawing of the shot has its emitter one cell behind the one of the aim, the bow is where it was */
const SHOT_SHIFT = 1;
/** how long the drawing of the shot is on the screen: the next one has a string of its own */
const SHOT_DRAWN_MS = 240;

/** The string between the tips of the arms with its middle `mid` cells from the emitter; `lit`: the arms in light too. */
function bow(target: PixelTarget, s: CastSite, m: Point, mid: number, lit: 'hot' | 'bright' | null): void {
  const to = ([x, y]: readonly [number, number]): Point => ({ x: m.x + 0.5 + x, y: m.y + 0.5 + y });
  inked(target, at(s.ramp, L.dark), (b) => {
    for (const tie of TIES) stroke(b, [to(tie), to([mid, 0])], 0.7, () => at(s.ramp, L.white));
    if (lit) for (const arm of [UPPER, LOWER]) stroke(b, arm.map(to), 1.1, () => at(s.ramp, lit === 'hot' ? L.hot : L.bright));
  });
}

/** After the shot: the string snaps forward and rings out, a disc of air leaves with the bolt. The bow kicks back with him. */
function twang(target: PixelTarget, s: CastSite): void {
  const t = s.shotMs ?? -1;
  if (t < 0) return;
  if (t < SHOT_DRAWN_MS) {
    const m = muzzleAt(s, HEAVY_BOW);
    const ring = t < 25 ? 3 : t < 170 ? Math.round(-3 * Math.cos(t / 11) * (1 - t / 190)) : 0;
    bow(own(target, m.x, s.dir), s, { x: m.x + SHOT_SHIFT, y: m.y }, SLACK + ring, t < 60 ? 'hot' : null);
  }
  const u = seg(t, 0, 130);
  if (u >= 1) return;
  const e = outCubic(u);
  const air = crumbling(own(target, s.x, s.dir), seg(t, 60, 130), s.seed + 1);
  arcBand(air, { cx: s.x + TIP_LOADED + 3 * e, cy: s.y + 0.5, radius: 3 + 1.5 * e, sy: 2.4, from: -TAU / 4, span: TAU / 2, width: () => 2.4 * (1 - 0.5 * u), paint: (d) => at(s.ramp, d < 0.5 ? L.white : L.hot) });
}

/** One wall of air, a flat ring seen almost from the side, that stands up across the way of the bolt. */
function wall(b: PixelTarget, s: CastSite, x: number, y: number, size: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  const g = outCubic(k);
  const rx = size * (0.26 + 0.12 * g);
  arcBand(crumbling(b, seg(k, 0.5, 1), s.seed + size), { cx: x, cy: y + 0.5, radius: rx, sy: (size * (1 + 0.5 * g)) / rx, from: 0, span: TAU - 1e-6, width: () => (g < 0.6 ? 1.6 : 1.1), paint: (d) => at(s.ramp, k < 0.3 && d < 0.5 ? L.white : d < 0.5 ? L.hot : L.body) });
}

const FLASH = [{ a: 0, r: 15 }, { a: 1.1, r: 12 }, { a: -1.1, r: 12 }, { a: 2.2, r: 9 }, { a: -2.2, r: 9 }, { a: Math.PI, r: 6 }];

export const heavyBolt: CastLook = {
  name: 'heavy-bolt',
  impactMs: BOLT_IMPACT_MS,
  shot: HEAVY_BOW,
  otherRamps: [IRON, GOLD, WOOD],

  unfold(target, s, t, motionMs, charge) {
    const u = writing(s.windowMs, t, 0, FIGURE_DONE);
    const loaded = charge && charging(s.windowMs, t) > 0;
    const b = own(target, s.x, s.dir);
    // each click is quick, then the winch holds
    const clicks = Math.floor(u * 4 + 1e-6);
    const wound = (clicks + (clicks < 4 ? clamp01((u * 4 - clicks) * 2.2) : 0)) / 4;
    const hum = loaded && Math.floor(motionMs / 24) % 2 ? 1 : 0;
    bow(b, s, s, Math.round(lerp(SLACK, WOUND, wound)) - hum, loaded ? 'hot' : 'bright');
    for (let i = 0; i < clicks; i++) {
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) b.put(s.x - 2 - i * 4 + x, s.y + 16 + y, loaded ? at(s.ramp, L.white) : at(GOLD, L.hot));
    }
  },

  release(b, s) {
    flying(b, s, s, 0, TIP_LOADED);
  },

  flight(b, s, f: FlightPath, tFlight) {
    const p = onAim(s, flightPixel(f, tFlight));
    const to = landedAt(s, flightPixel(f, f.durationMs));
    const slope = slopeOf(to.x - s.x, to.y - s.y);
    const tip = Math.round(lerp(TIP_LOADED, TIP_LANDED, clamp01(tFlight / f.durationMs)));
    twang(b, s);
    if (tFlight > 24) wake(own(b, p.x, s.dir), s, { x: p.x + tip, y: p.y }, slope, tFlight);
    flying(b, s, p, slope * clamp01(tFlight / 40), tip);
  },

  missile(b, s, at0) {
    const p = onAim(s, at0);
    flying(b, s, p, slopeOf(p.x - s.x, p.y - s.y), Math.max(TIP_LANDED, TIP_LOADED - Math.round(Math.abs(p.x - s.x) / 4)));
  },

  impact(target, s, chest, _v, t) {
    twang(target, s);
    const p = landedAt(s, chest);
    const b = own(target, p.x, s.dir);
    const slope = slopeOf(p.x - s.x, p.y - s.y);
    for (const [from, x, size] of [[24, -2, 11], [54, 10, 8]]) wall(b, s, p.x + x, Math.round(p.y + slope * x), size, seg(t, from, from + 170));
    // metal sparks fly back out of the hole and fall
    for (let i = 0; i < 9; i++) {
      const life = randRange(150, 300, s.seed, 51, i);
      const k = t - 20;
      if (k < 0 || k > life) continue;
      const a = Math.PI + randRange(-1, 1.2, s.seed, 52, i);
      const d = 5 + randRange(0.06, 0.13, s.seed, 53, i) * k;
      const [x, y] = [Math.floor(p.x + Math.cos(a) * d), Math.floor(p.y + Math.sin(a) * d + 0.0002 * k * k)];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) b.put(x + dx, y + dy, at(GOLD, k < life * 0.5 ? L.white : L.bright));
    }
    // the head is in the target, the rest of the bolt stands out of it and quivers
    const shake = t < 40 ? 0 : 1.6 * Math.exp(-t / 90) * Math.sin(t / 9);
    bolt(crumbling(b, seg(t, 270, BOLT_IMPACT_MS), s.seed), { x: p.x + TIP_LANDED, y: p.y }, slope + shake / 14, 5, LONG);
    // only the hole flashes: with the whole bolt in white it is a bone
    if (t < 34) inked(b, at(s.ramp, L.body), (q) => burst(q, p.x + 3.5, p.y + 0.5, FLASH, 4, (d) => at(s.ramp, d < 0.75 ? L.white : L.hot)));
  },
};
