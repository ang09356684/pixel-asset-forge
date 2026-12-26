/**
 * Spell impact at the target. Frame 0 is a white "hero" frame that covers the orb's last position
 * (a disc the orb's size plus a smear back along the incoming direction), so the orb → impact
 * hand-off never shows a blank frame or two objects.
 *
 *  - 'star': white burst, tapered rays (long one along the travel direction), a ring that expands
 *    and breaks into arcs, sparks with gravity, a few embers.
 *  - 'shock': white disc that hollows into a thick shock ring, eaten away by a noise threshold,
 *    with sparkles popping around it and sparks.
 */
import type { PixelTarget } from '../buffer';
import { at, L, type Ramp } from '../color';
import { TAU, clamp01, outBack, outCubic, outQuad, seg, wrapAngle } from '../ease';
import { annulus, capsule, checker, disc, dither, ellipsePixels, sparkle } from '../raster';
import { noise2, rand01, randRange } from '../rng';
import type { Point } from '../types';

export type ImpactVariant = 'star' | 'shock';

/** Longest impact (the 'shock' look); 'star' ends earlier — see impactDurationMs. */
export const IMPACT_MS = 420;
/** Length of the hero (all-white) part at the start of the impact: two frames at 60 fps. */
export const IMPACT_HERO_MS = 30;

export const impactDurationMs = (variant: ImpactVariant): number => (variant === 'shock' ? 420 : 380);

export interface ImpactParams {
  at: Point;
  /** incoming velocity (sprite px / ms) — direction of the rays and smear */
  velocity: Point;
  orbRadius: number;
  ramp: Ramp;
  variant: ImpactVariant;
  seed: number;
}

/** The orb's footprint at arrival: white disc + smear back along the path. Used by both looks. */
function heroSmear(target: PixelTarget, p: ImpactParams, r: number, colour: number): void {
  const cx = p.at.x + 0.5;
  const cy = p.at.y + 0.5;
  const sp = Math.hypot(p.velocity.x, p.velocity.y);
  const dx = sp > 0 ? p.velocity.x / sp : 1;
  const dy = sp > 0 ? p.velocity.y / sp : 0;
  const len = Math.min(16, sp * 26);
  disc(target, cx, cy, r, colour);
  if (len > 1) capsule(target, cx - dx * len, cy - dy * len, cx, cy, (u) => Math.max(0.6, (r - 1) * u), colour);
}

/** Sparks thrown from the hit: 2-pixel streaks (white head, ramp tail) under gravity. */
function sparks(target: PixelTarget, p: ImpactParams, t: number, count: number, scale: number): void {
  const sp = Math.hypot(p.velocity.x, p.velocity.y);
  const base = sp > 0 ? Math.atan2(p.velocity.y, p.velocity.x) : 0;
  const g = 0.00045; // px / ms²
  for (let i = 0; i < count; i++) {
    const life = randRange(200, 360, p.seed, 31, i);
    if (t >= life) continue;
    const forward = i < count * 0.75;
    const ang = (forward ? base : base + Math.PI) + randRange(-1.15, 1.15, p.seed, 32, i) - 0.35;
    const v = randRange(0.07, 0.2, p.seed, 33, i) * scale;
    const drag = 0.004;
    const f = (1 - Math.exp(-drag * t)) / drag;
    const x = p.at.x + 0.5 + Math.cos(ang) * v * f;
    const y = p.at.y + 0.5 + Math.sin(ang) * v * f + 0.5 * g * t * t;
    const q = t / life;
    // velocity now → tail direction
    const vx = Math.cos(ang) * v * Math.exp(-drag * t);
    const vy = Math.sin(ang) * v * Math.exp(-drag * t) + g * t;
    const vl = Math.hypot(vx, vy) || 1;
    const tail = Math.min(3, 1 + vl * 12);
    const hx = Math.floor(x);
    const hy = Math.floor(y);
    if (q > 0.7 && !dither(hx, hy, (1 - q) / 0.3)) continue;
    target.put(hx, hy, at(p.ramp, q < 0.35 ? L.white : q < 0.65 ? L.hot : L.bright));
    for (let k = 1; k < tail; k++) {
      target.put(Math.floor(x - (vx / vl) * k), Math.floor(y - (vy / vl) * k), at(p.ramp, q < 0.5 ? L.bright : L.body));
    }
  }
}

function drawStar(target: PixelTarget, p: ImpactParams, t: number): void {
  const { ramp } = p;
  const cx = p.at.x + 0.5;
  const cy = p.at.y + 0.5;
  const sp = Math.hypot(p.velocity.x, p.velocity.y);
  const base = sp > 0 ? Math.atan2(p.velocity.y, p.velocity.x) : 0;
  const R = p.orbRadius;
  const hero = t < IMPACT_HERO_MS;
  const white = at(ramp, L.white);

  // ring: expands, steps darker, breaks into arcs
  if (t >= 30 && t < 330) {
    const u = seg(t, 30, 330);
    const r = R + 1 + 15 * outCubic(u);
    const level = u < 0.2 ? L.hot : u < 0.45 ? L.bright : u < 0.7 ? L.body : L.dim;
    const gap = clamp01((u - 0.3) / 0.7) * 0.8;
    const segs = 7;
    const rot = rand01(p.seed, 41) * TAU;
    for (const px of ellipsePixels(Math.round(r * 2) / 2)) {
      const a = wrapAngle(px.g - rot) / (TAU / segs);
      const frac = a - Math.floor(a);
      if (frac > 1 - gap) continue;
      target.put(p.at.x + px.x, p.at.y + px.y, at(ramp, level));
    }
  }

  sparks(target, p, t, 12, 1);

  // embers: slow, blinking, dithering out
  for (let i = 0; i < 5; i++) {
    const t0 = randRange(40, 120, p.seed, 51, i);
    const life = randRange(200, 255, p.seed, 52, i);
    const age = t - t0;
    if (age < 0 || age >= life) continue;
    const a = rand01(p.seed, 53, i) * TAU;
    const d = R + 2 + 0.03 * age;
    const x = Math.floor(cx + Math.cos(a) * d);
    const y = Math.floor(cy + Math.sin(a) * d - 0.025 * age);
    if (Math.floor(age / 33) % 3 === 2) continue;
    if (!dither(x, y, 1 - age / life + 0.2)) continue;
    target.put(x, y, at(ramp, L.bright));
  }

  // rays
  const rayK = t < IMPACT_HERO_MS ? 0 : t < 100 ? 1 : t < 165 ? 2 : 3;
  if (rayK < 3) {
    const rays: [number, number, number][] = [
      // angle offset, length, half width
      [0, R + 13, 1.8],
      [Math.PI, R + 6, 1.4],
      [Math.PI / 2, R + 9, 1.5],
      [-Math.PI / 2, R + 9, 1.5],
      [Math.PI / 4 + 0.2, R + 4, 1.0],
      [-Math.PI / 4 - 0.4, R + 3, 1.0],
    ];
    rays.forEach(([off, len0, w0], i) => {
      if (rayK === 2 && i !== 0) return;
      const len = len0 * (rayK === 0 ? 1 : rayK === 1 ? 1.25 : 1.35);
      const w = w0 * (rayK === 0 ? 1 : rayK === 1 ? 0.7 : 0.6);
      const from = rayK === 0 ? 0 : rayK === 1 ? 0.15 : 0.4;
      const a = base + off;
      const ex = cx + Math.cos(a) * len;
      const ey = cy + Math.sin(a) * len;
      const sx = cx + Math.cos(a) * len * from;
      const sy = cy + Math.sin(a) * len * from;
      capsule(
        target,
        sx,
        sy,
        ex,
        ey,
        (u) => w * Math.pow(1 - u, 1.4) + 0.45,
        (u) => {
          if (hero) return white;
          const shift = rayK - 1;
          const lv = u < 0.3 ? L.white - shift : u < 0.62 ? L.hot - shift : u < 0.88 ? L.bright - shift : L.body - shift;
          return at(ramp, lv);
        },
      );
    });
  }

  // core
  if (hero) {
    heroSmear(target, p, R + 2, white);
  } else if (t < 150) {
    const u = seg(t, IMPACT_HERO_MS, 150);
    const r = R + 1 - (R - 1) * outQuad(u);
    disc(target, cx, cy, r + 1, at(ramp, u < 0.5 ? L.hot : L.bright));
    disc(target, cx, cy, Math.max(0.8, r * 0.6), white);
  }
}

function drawShock(target: PixelTarget, p: ImpactParams, t: number): void {
  const { ramp } = p;
  const cx = p.at.x + 0.5;
  const cy = p.at.y + 0.5;
  const R = p.orbRadius;
  const white = at(ramp, L.white);

  if (t < IMPACT_HERO_MS) {
    heroSmear(target, p, R + 3, white);
  } else if (t < 300) {
    const u = seg(t, IMPACT_HERO_MS, 300);
    const outer = R + 3 + 15 * outCubic(u);
    const inner = outer * (0.15 + 0.8 * outQuad(seg(u, 0, 0.8)));
    const eat = seg(u, 0.35, 1) * 1.1;
    annulus(target, cx, cy, outer, inner, (d, _a, x, y) => {
      if (eat > 0 && noise2(x * 0.5, y * 0.5, p.seed + 3) < eat) return 0;
      // depth from the outer edge: bright rim, darker inside
      const q = (outer - d * outer) / Math.max(1, outer - inner);
      const lv = (q < 0.25 ? L.white : q < 0.55 ? L.hot : L.bright) - Math.floor(u * 3);
      return at(ramp, Math.max(L.dim, lv));
    });
    if (u < 0.3) disc(target, cx, cy, Math.max(1, R - 1 - u * 8), white);
  }

  // sparkles popping around the ring
  for (let i = 0; i < 4; i++) {
    const t0 = 40 + i * 45;
    const age = t - t0;
    if (age < 0 || age >= 150) continue;
    const a = rand01(p.seed, 61, i) * TAU;
    const d = R + 5 + 9 * rand01(p.seed, 62, i);
    const arm = age < 50 ? 3 * outBack(age / 50) : 3 * (1 - (age - 50) / 100);
    sparkle(target, cx + Math.cos(a) * d, cy + Math.sin(a) * d, arm, white, at(ramp, L.hot), at(ramp, L.bright));
  }

  sparks(target, p, t, 8, 1.1);

  // last wisps: a checkered ring dot pattern that fades out
  if (t >= 300 && t < IMPACT_MS) {
    const u = seg(t, 300, IMPACT_MS);
    const r = R + 18 + 2 * u;
    for (const px of ellipsePixels(Math.round(r))) {
      const x = p.at.x + px.x;
      const y = p.at.y + px.y;
      if (!checker(x, y) || !dither(x, y, 1 - u)) continue;
      target.put(x, y, at(ramp, L.dim));
    }
  }
}

export function drawImpact(target: PixelTarget, p: ImpactParams, t: number): void {
  if (t < 0 || t >= impactDurationMs(p.variant)) return;
  if (p.variant === 'shock') drawShock(target, p, t);
  else drawStar(target, p, t);
}
