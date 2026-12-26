/** Drawing helpers shared by the enemies' attack looks. Pure, whole pixels, no blending (see raster.ts). */
import { masked, type PixelTarget } from '../../buffer';
import { at, L, type Packed, type Ramp } from '../../color';
import { TAU, clamp01, wrapAngle } from '../../ease';
import { capsule, disc, dither, line } from '../../raster';
import { noise2 } from '../../rng';
import type { Point } from '../../types';
import { flightPixel, type FlightPath } from '../orb';

const KEY = 8192;
const HALF = KEY / 2;

/**
 * Draw something with a one-pixel rim around its whole outline, so that it stays readable on top of a sprite or a busy
 * background. The drawing is collected first; the rim only goes where the drawing itself has no pixel.
 */
export function inked(target: PixelTarget, rim: Packed, draw: (t: PixelTarget) => void): void {
  const px = new Map<number, Packed>();
  draw({
    put(x, y, c) {
      if (c) px.set((Math.floor(y) + HALF) * KEY + Math.floor(x) + HALF, c);
    },
  });
  for (const k of px.keys()) {
    for (const n of [k - 1, k + 1, k - KEY, k + KEY]) if (!px.has(n)) target.put((n % KEY) - HALF, Math.floor(n / KEY) - HALF, rim);
  }
  for (const [k, c] of px) target.put((k % KEY) - HALF, Math.floor(k / KEY) - HALF, c);
}

/** Looks are drawn as seen by an enemy (going left); for one going right the drawing is mirrored about pixel column x. */
export function facing(target: PixelTarget, x: number, dir: 1 | -1): PixelTarget {
  return dir === -1 ? target : { put: (px, py, c) => target.put(2 * x - Math.floor(px), py, c) };
}

/** Eaten away by noise as u goes 0 → 1. */
export function crumbling(target: PixelTarget, u: number, seed: number): PixelTarget {
  return u <= 0 ? target : masked(target, (x, y) => noise2(x * 0.45, y * 0.45, seed) > u * 1.05 && dither(x, y, 1.3 - u));
}

/** Thick stroke through points, as if painted: `upTo` 0..1 of its length. paint(u) along the whole stroke. */
export function stroke(target: PixelTarget, pts: readonly Point[], halfWidth: number | ((u: number) => number), paint: (u: number) => Packed, upTo = 1): void {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
  const total = lens.reduce((a, b) => a + b, 0) || 1;
  let done = 0;
  for (let i = 0; i < lens.length; i++) {
    const left = clamp01(upTo) * total - done;
    if (left <= 0) return;
    const k = Math.min(1, left / (lens[i] || 1));
    const [a, b] = [pts[i], pts[i + 1]];
    const u = (v: number) => (done + v * k * lens[i]) / total;
    capsule(target, a.x, a.y, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, typeof halfWidth === 'number' ? halfWidth : (v) => halfWidth(u(v)), (v) => paint(u(v)));
    done += lens[i];
  }
}

/** A curved, tapering tongue (flame, thorn, horn) from a to b; `bend` pushes its middle sideways by that many pixels. */
export function tongue(target: PixelTarget, a: Point, b: Point, bend: number, width: number, paint: (u: number) => Packed): void {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const m = { x: (a.x + b.x) / 2 - ((b.y - a.y) / len) * bend, y: (a.y + b.y) / 2 + ((b.x - a.x) / len) * bend };
  const n = Math.max(3, Math.ceil(len * 1.6));
  // tip first, so that the hot root lies on top
  for (let i = n; i >= 0; i--) {
    const u = i / n;
    const v = 1 - u;
    disc(target, v * v * a.x + 2 * v * u * m.x + u * u * b.x, v * v * a.y + 2 * v * u * m.y + u * u * b.y, Math.max(0.5, width * v ** 0.8), paint(u));
  }
}

/** Flame colouring along a tongue: white-hot root, dark tip. `drop` cools the whole tongue. */
export const flameLevel = (ramp: Ramp, u: number, drop = 0): Packed =>
  at(ramp, Math.max(L.dim, (u < 0.2 ? L.white : u < 0.42 ? L.hot : u < 0.68 ? L.bright : L.body) - drop));

/** A long faceted crystal from a to b: widest at `belly` (0..1), light on one side, dark on the other. */
export function crystal(target: PixelTarget, a: Point, b: Point, width: number, belly: number, light: Packed, mid: Packed, dark: Packed): void {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len = Math.hypot(vx, vy) || 1;
  // the lit facet is the one that faces up
  const up = vx >= 0 ? 1 : -1;
  for (let y = Math.floor(Math.min(a.y, b.y) - width - 1); y <= Math.max(a.y, b.y) + width + 1; y++) {
    for (let x = Math.floor(Math.min(a.x, b.x) - width - 1); x <= Math.max(a.x, b.x) + width + 1; x++) {
      const px = x + 0.5 - a.x;
      const py = y + 0.5 - a.y;
      const u = (px * vx + py * vy) / (len * len);
      if (u < 0 || u > 1) continue;
      const d = ((px * vy - py * vx) / len) * up; // > 0 above the axis
      const w = Math.max(0.55, width * (u < belly ? u / belly : (1 - u) / (1 - belly)));
      if (Math.abs(d) > w) continue;
      target.put(x, y, d > w * 0.3 ? light : d > -w * 0.35 ? mid : dark);
    }
  }
}

export interface Spike {
  /** angle (radians, screen) and length */
  a: number;
  r: number;
}

/** A filled star with uneven spikes: between two spikes the edge dips to `inner`. paint(q): 0 centre … 1 edge. */
export function burst(target: PixelTarget, cx: number, cy: number, spikes: readonly Spike[], inner: number, paint: (q: number) => Packed): void {
  const s = [...spikes].map((k) => ({ a: wrapAngle(k.a), r: k.r })).sort((p, q) => p.a - q.a);
  const max = Math.max(...s.map((k) => k.r));
  for (let y = Math.floor(cy - max); y <= cy + max; y++) {
    for (let x = Math.floor(cx - max); x <= cx + max; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const d = Math.hypot(dx, dy);
      if (d > max) continue;
      const a = wrapAngle(Math.atan2(dy, dx));
      let i = s.findIndex((k) => k.a > a);
      if (i < 0) i = 0;
      const right = s[i];
      const left = s[(i - 1 + s.length) % s.length];
      const span = wrapAngle(right.a - left.a) || TAU;
      const v = wrapAngle(a - left.a) / span;
      // straight edges from a tip down to the dip halfway: narrow, pointed spikes
      const tip = v < 0.5 ? left.r : right.r;
      const e = Math.abs(v - 0.5) * 2;
      const edge = inner + (tip - inner) * e ** 2.4;
      if (d <= edge) target.put(x, y, paint(d / edge));
    }
  }
}

/** One character per pixel ('.' = empty) centred on pixel (x, y), at `size` of its full size (nearest neighbour). */
export function glyph(target: PixelTarget, x: number, y: number, rows: readonly string[], colours: Readonly<Record<string, Packed>>, size = 1): void {
  const h = rows.length;
  const w = rows[0].length;
  const W = Math.max(1, Math.round(w * size));
  const H = Math.max(1, Math.round(h * size));
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const ch = rows[Math.floor(((j + 0.5) * h) / H)][Math.floor(((i + 0.5) * w) / W)];
      if (ch !== '.') target.put(x - (W >> 1) + i, y - (H >> 1) + j, colours[ch]);
    }
  }
}

/** Broken stones, lit from the upper left (glyphs). */
export const STONES: readonly (readonly string[])[] = [
  ['.4444..', '4554433', '.443332', '..33222', '...22..'],
  ['...44', '.4554', '44433', '43322', '.22..'],
  ['4444.', '45433', '.3322'],
  ['44..', '4543', '.433', '..32'],
];

/** One cloud of dust lying on the ground row: lit from above, with ragged holes that grow as `thin` goes 0 → 1. */
export function dustPuff(target: PixelTarget, x: number, y: number, r: number, o: { ground: number; thin: number; ramp: Ramp; seed: number }): void {
  disc(target, x, y, r, (d, px, py) => {
    if (py > o.ground || (d > 0.8 && !dither(px, py, 0.6)) || noise2((px - x) * 0.33, (py - y) * 0.5, o.seed) < o.thin * 1.05) return 0;
    return at(o.ramp, px - x + (py - y) * 1.8 < -r * 0.7 ? L.bright : d < 0.6 ? L.body : L.dim);
  });
}

/** Glyph colours: '0'–'6' are the levels of `main`, 'a'–'g' the levels of `other`. */
export function palette(main: Ramp, other: Ramp = main): Record<string, Packed> {
  const out: Record<string, Packed> = {};
  for (let i = 0; i < 7; i++) {
    out[String(i)] = at(main, i);
    out['abcdefg'[i]] = at(other, i);
  }
  return out;
}

/** Every colour → one colour (the white first frames of a release or an impact). */
export function flat(target: PixelTarget, c: Packed): PixelTarget {
  return { put: (x, y, p) => p && target.put(x, y, c) };
}

/**
 * The first impact frames: the missile in white where it lands, smeared back over where it was a moment ago, so the
 * impact always starts on top of the missile's last positions.
 */
export function whiteSmear(target: PixelTarget, ramp: Ramp, at0: Point, velocity: Point, halfHeight: number, missile: (t: PixelTarget, p: Point) => void): void {
  const white = flat(target, at(ramp, L.white));
  const back = { x: at0.x - velocity.x * 26, y: at0.y - velocity.y * 26 };
  capsule(target, back.x + 0.5, back.y + 0.5, at0.x + 0.5, at0.y + 0.5, (u) => Math.max(0.6, halfHeight * u), at(ramp, L.white));
  missile(white, at0);
}

/** Where the missile was `backMs` ago, or null before it left. */
export const trailPoint = (f: FlightPath, tFlight: number, backMs: number): Point | null => (tFlight < backMs ? null : flightPixel(f, tFlight - backMs));

/** 1-pixel polyline through points (rounded to whole pixels). */
export function thread(target: PixelTarget, pts: readonly Point[], paint: (i: number) => Packed): void {
  for (let i = 1; i < pts.length; i++) line(target, Math.round(pts[i - 1].x), Math.round(pts[i - 1].y), Math.round(pts[i].x), Math.round(pts[i].y), paint(i));
}
