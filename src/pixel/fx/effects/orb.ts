/**
 * The spell orb and its flight path/trail. Everything here is a pure function of time.
 */
import type { PixelTarget } from '../buffer';
import { at, L, type Ramp } from '../color';
import { TAU, clamp01 } from '../ease';
import { checker, disc } from '../raster';
import { rand01 } from '../rng';
import type { Point } from '../types';

/**
 * Orb layers, outside in: checkered dark halo (r+2), body rim (r+1), body (r), hot inner disc
 * offset up-left, white core, 1-pixel specular. Centred on pixel (x, y).
 */
export function drawOrb(target: PixelTarget, x: number, y: number, r: number, ramp: Ramp, tMs: number, opts: { halo?: boolean } = {}): void {
  const cx = Math.floor(x) + 0.5;
  const cy = Math.floor(y) + 0.5;
  // a 2-frame shimmer: radius steps by half a pixel, never fades
  const rr = r + (Math.floor(tMs / 50) % 2 === 0 ? 0 : 0.4);
  if (opts.halo !== false && rr >= 3) {
    disc(target, cx, cy, rr + 2, (_d, px, py) => (checker(px, py) ? at(ramp, L.dark) : 0));
  }
  disc(target, cx, cy, rr + 1, at(ramp, L.body));
  disc(target, cx, cy, rr, at(ramp, L.bright));
  const off = rr * 0.22;
  disc(target, cx - off, cy - off, rr * 0.72, at(ramp, L.hot));
  disc(target, cx - off, cy - off, Math.max(0.8, rr * 0.4), at(ramp, L.white));
  if (rr >= 3) target.put(Math.floor(cx - rr * 0.55), Math.floor(cy - rr * 0.6), at(ramp, L.white));
}

export interface FlightPath {
  /** emitter at the moment of release (start of the path) */
  from: Point;
  /** target at time tFlight (ms since the flight began); may move */
  to: (tFlight: number) => Point;
  durationMs: number;
  /** sideways bulge at mid-flight in sprite px (negative = upward, for flights either way) */
  arc: number;
  /** optional custom path; its ends are corrected onto from / to(t) so the hand-offs always meet */
  path?: (u: number) => Point;
}

/** Flight easing: leaves the staff gently (no jump from the collapse) and speeds up into the target. */
export const flightEase = (u: number): number => {
  const x = clamp01(u);
  return 0.4 * x + 0.6 * x * x;
};

/** Orb position (continuous) at tFlight ms into the flight. Exactly `from` at 0 and `to(D)` at D. */
export function flightPoint(f: FlightPath, tFlight: number): Point {
  const D = Math.max(1, f.durationMs);
  const u = clamp01(tFlight / D);
  const to = f.to(Math.min(tFlight, D));
  if (f.path) {
    const p = f.path(u);
    const p0 = f.path(0);
    const p1 = f.path(1);
    return {
      x: p.x + (f.from.x - p0.x) * (1 - u) + (to.x - p1.x) * u,
      y: p.y + (f.from.y - p0.y) * (1 - u) + (to.y - p1.y) * u,
    };
  }
  const e = flightEase(u);
  const dx = to.x - f.from.x;
  const dy = to.y - f.from.y;
  const len = Math.hypot(dx, dy) || 1;
  const bulge = f.arc * 4 * u * (1 - u);
  // perpendicular that points up for a rightward flight
  const nx = dy / len;
  const ny = -dx / len;
  const side = dx >= 0 ? 1 : -1;
  return {
    x: f.from.x + dx * e + nx * bulge * -side,
    y: f.from.y + dy * e + ny * bulge * -side,
  };
}

/** Orb pixel at tFlight (whole pixels). */
export const flightPixel = (f: FlightPath, tFlight: number): Point => {
  const p = flightPoint(f, tFlight);
  return { x: Math.round(p.x), y: Math.round(p.y) };
};

/** Speed in sprite px per ms near the end of the flight (for the impact smear). */
export function arrivalVelocity(f: FlightPath): Point {
  const D = Math.max(1, f.durationMs);
  const a = flightPoint(f, D - 8);
  const b = flightPoint(f, D);
  return { x: (b.x - a.x) / 8, y: (b.y - a.y) / 8 };
}

const TRAIL_STEP_MS = 12;
const TRAIL_COUNT = 8;

/**
 * Orb in flight with its trail: past positions on the same path, shrinking and stepping down the
 * ramp; the oldest two are checkered. Plus seeded motes shed behind it.
 */
export function drawFlight(target: PixelTarget, f: FlightPath, tFlight: number, orbRadius: number, ramp: Ramp, seed: number): void {
  if (tFlight < 0 || tFlight >= f.durationMs) return;
  // motes: shed every 18 ms, drift sideways and fade by stepping darker then checkering out
  const moteEvery = 18;
  const moteLife = 140;
  for (let k = Math.max(0, Math.floor((tFlight - moteLife) / moteEvery)); k * moteEvery <= tFlight; k++) {
    const born = k * moteEvery;
    const age = tFlight - born;
    if (age < 0 || age >= moteLife) continue;
    const p = flightPoint(f, born);
    const q = age / moteLife;
    const ang = rand01(seed, 21, k) * TAU;
    const sp = 0.02 + 0.03 * rand01(seed, 22, k);
    const mx = Math.round(p.x + Math.cos(ang) * (orbRadius * 0.8 + sp * age));
    const my = Math.round(p.y + Math.sin(ang) * (orbRadius * 0.8 + sp * age) - 0.01 * age);
    if (q > 0.6 && !checker(mx, my, k)) continue;
    target.put(mx, my, at(ramp, q < 0.3 ? L.hot : q < 0.6 ? L.bright : L.body));
  }
  for (let i = TRAIL_COUNT; i >= 1; i--) {
    const tt = tFlight - i * TRAIL_STEP_MS;
    if (tt < 0) continue;
    const p = flightPixel(f, tt);
    const k = i / (TRAIL_COUNT + 1);
    const r = orbRadius * (1 - k) * 0.95;
    if (r < 0.6) continue;
    const level = Math.max(L.dark, L.hot - Math.floor(i * 0.6));
    const sparse = i >= TRAIL_COUNT - 1;
    disc(target, p.x + 0.5, p.y + 0.5, r, (_d, px, py) => (sparse && !checker(px, py) ? 0 : at(ramp, level)));
  }
  const p = flightPixel(f, tFlight);
  drawOrb(target, p.x, p.y, orbRadius, ramp, tFlight);
}
