/**
 * banshee: a scream. Arcs of sound leave the hand towards the player one after another and widen, the outermost one jagged
 * like a shriek; no ring, no runes. The missile is a travelling sound wave (arcs, widest in front); it lands as ripples that shiver outwards.
 */
import { masked, type PixelTarget } from '../../buffer';
import { at, L, type Packed } from '../../color';
import { TAU, inQuad, outCubic, seg } from '../../ease';
import { checker } from '../../raster';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { HERO_FRACTION } from '../magicCircle';
import { crumbling, facing, flat, inked, thread, trailPoint, whiteSmear } from './brush';

const LEFT = Math.PI;
/** one shiver of the arcs */
const SHIVER_MS = 45;
const WAIL_IMPACT_MS = 400;

const triangle = (v: number): number => Math.abs((((v % 1) + 1) % 1) * 4 - 2) - 1;

/** An arc around (cx, cy) facing `a0`, its radius swinging by `amp` in `teeth` jags; `thick` rows deep (inwards). */
function soundArc(target: PixelTarget, cx: number, cy: number, r: number, a0: number, half: number, o: { amp?: number; teeth?: number; phase?: number; thick?: number }, colour: Packed): void {
  const { amp = 0, teeth = 6, phase = 0, thick = 1 } = o;
  const n = Math.max(8, Math.ceil(r * half * 3));
  for (let k = thick - 1; k >= 0; k--) {
    const pts: Point[] = [];
    for (let i = 0; i <= n; i++) {
      const v = i / n;
      const a = a0 - half + 2 * half * v;
      const rr = r - k + amp * triangle(v * teeth + phase);
      pts.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr });
    }
    thread(target, pts, () => colour);
  }
}

/**
 * Radius (fraction), half opening, level, rows, and when it leaves the hand and stands. The widest goes first, so that
 * from the first moment on the scream is seen growing out of the hand: small ones follow big ones. The last one is the
 * shriek itself, at the full radius.
 */
const ARCS = [
  { r: 0.36, half: 1.1, level: L.bright, thick: 1, from: 0.45, to: FIGURE_DONE },
  { r: 0.66, half: 1.2, level: L.bright, thick: 2, from: 0.22, to: 0.74 },
  { r: 1, half: 1.3, level: L.hot, thick: 2, from: 0, to: 0.58 },
] as const;

function figure(target: PixelTarget, s: CastSite, scale: number, grown: (i: number) => number, motionMs: number, drop = 0): void {
  const beat = Math.floor(motionMs / SHIVER_MS);
  inked(target, at(s.ramp, L.shadow), (t) => {
    ARCS.forEach((arc, i) => {
      const g = grown(i);
      if (g <= 0) return;
      const last = i === ARCS.length - 1;
      const r = Math.max(2, s.radius * arc.r * g * scale - (last ? 0 : (beat + i) % 2));
      const c = at(s.ramp, g < 1 ? L.white : arc.level - drop);
      soundArc(t, s.x, s.y, r, LEFT, arc.half * (0.55 + 0.45 * g), { amp: last ? 1.2 * g * scale : 0, teeth: 8, phase: (beat % 2) * 0.5, thick: Math.ceil(arc.thick * g) }, c);
      // a weaker answer behind the hand
      if (i < 2) soundArc(t, s.x, s.y, r, 0, 0.42 * g, {}, at(s.ramp, L.body - drop));
    });
  });
}

/** The travelling wave: arcs around a point behind it, the front one the widest and brightest. */
function wave(target: PixelTarget, s: CastSite, p: Point, t: number, size: number): void {
  const beat = Math.floor(t / 34) % 2;
  inked(facing(target, p.x, s.dir), at(s.ramp, L.shadow), (b) => {
    const arcs: [number, number, number, number, number][] = [
      // apex x, radius, half opening, rows, level
      [9, 5, 0.75, 1, L.body],
      [5, 7, 0.85, 1, L.bright],
      [1, 9, 0.95, 2, L.hot],
      [-4, 11, 1.0, 2, L.white],
    ];
    arcs.forEach(([x, r, half, thick, level], i) => {
      const rr = r * size;
      soundArc(b, p.x + Math.round(x * size) + rr, p.y + ((beat + i) % 2 === 0 ? 0 : 1) - (i === 3 ? beat : 0), rr, LEFT, half, { amp: i === 3 ? 0.8 : 0, teeth: 5, phase: beat * 0.5, thick }, at(s.ramp, level));
    });
  });
}

export const wail: CastLook = {
  name: 'wail',
  impactMs: WAIL_IMPACT_MS,

  unfold(target, s, t, motionMs, charge) {
    const b = facing(target, s.x, s.dir);
    const c = charge ? charging(s.windowMs, t) : 0;
    // faint pulses keep running outwards; in the charge they are drawn back into the hand
    if (charge) {
      const u = c > 0 ? 1 - ((t / 90) % 1) : (t / 150) % 1;
      soundArc(masked(b, (x, y) => checker(x, y)), s.x, s.y, 3 + (s.radius - 1) * u, LEFT, 1.35, {}, at(s.ramp, L.dim));
    }
    figure(b, s, 1, (i) => 1 - (1 - writing(s.windowMs, t, ARCS[i].from, ARCS[i].to)) ** 1.5, motionMs, c > 0.3 ? -1 : 0);
    if (c > 0) wave(target, s, { x: s.x, y: s.y }, t, 0.25 + 0.2 * c);
  },

  release(target, s, u, motionMs) {
    if (u < HERO_FRACTION) {
      figure(flat(facing(target, s.x, s.dir), at(s.ramp, L.white)), s, 1, () => 1, motionMs);
      return;
    }
    const k = seg(u, HERO_FRACTION, 1);
    figure(facing(target, s.x, s.dir), s, 1 - 0.75 * inQuad(k), () => 1, motionMs, 1);
    wave(target, s, { x: s.x, y: s.y }, u * 96, 0.45 + 0.55 * k);
  },

  flight(target, s, f, tf) {
    // what it leaves behind: arcs that stay where they were, thinning out
    for (let i = 3; i >= 1; i--) {
      const p = trailPoint(f, tf, i * 34);
      if (!p) continue;
      const b = facing(masked(target, (x, y) => checker(x, y, i)), p.x, s.dir);
      soundArc(b, p.x + 9, p.y, 11 - i, LEFT, 0.95 - i * 0.1, {}, at(s.ramp, L.body - (i > 1 ? 1 : 0)));
    }
    const p = trailPoint(f, tf, 0)!;
    wave(target, s, p, tf, 1);
  },

  missile(target, s, p, tf) {
    wave(target, s, p, tf, 1);
  },

  impact(target, s, p, velocity, t) {
    // ripples: whole rings, one after the other, each more shaken the further it gets
    for (let i = 3; i >= 0; i--) {
      const age = t - i * 62;
      if (age < 0 || age >= 210) continue;
      const u = age / 210;
      const r = 3 + 15 * outCubic(u);
      const b = u > 0.55 ? crumbling(target, (u - 0.55) * 1.6, s.seed + i) : target;
      const level = u < 0.2 ? L.white : u < 0.45 ? L.hot : u < 0.7 ? L.bright : L.body;
      soundArc(b, p.x, p.y, r, LEFT, TAU / 2, { amp: 0.4 + 1.6 * u, teeth: 9 + i, phase: (Math.floor(t / SHIVER_MS) % 2) * 0.5, thick: u < 0.5 ? 2 : 1 }, at(s.ramp, level));
    }
    if (t < 30) whiteSmear(target, s.ramp, p, velocity, 5, (b, q) => wave(b, s, q, 0, 1));
  },
};
