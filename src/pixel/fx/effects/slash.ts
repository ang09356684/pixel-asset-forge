/**
 * Sword slash: a crescent swept along an arc in ~60 ms, held through a hit-stop, then the tail
 * catches up with the head and the band is eaten away by noise. An inner echo, a dotted residue,
 * a sparkle at the blade tip and a few sparks from it.
 *
 * Angles are screen angles (0 = right, π/2 = down). dir 1 sweeps clockwise on screen (increasing
 * angle), −1 anticlockwise.
 */
import type { PixelTarget } from '../buffer';
import { at, fitRamp, L, type Ramp } from '../color';
import { clamp01, outBack, outCubic, seg, smoothstep, wrapAngle } from '../ease';
import { arcBand, checker, dither, sparkle } from '../raster';
import { noise2, randRange } from '../rng';
import type { FxEffect, Point } from '../types';

export interface SlashParams {
  /** pivot of the swing, layer sprite px */
  centre: Point;
  /** outer edge radius (≈ half a character height for a full swing) */
  radius: number;
  /** start and end angle of the swing (radians, screen) */
  from: number;
  to: number;
  /** 1 = clockwise on screen, −1 = anticlockwise */
  dir: 1 | -1;
  /** maximum band thickness */
  width?: number;
  /** the swing's plane: squash then rotate (default sy 0.8, rot 0) */
  sy?: number;
  rot?: number;
  ramp: Ramp;
  seed?: number;
}

export const SLASH_SWEEP_MS = 60;
/** hit-stop hold after the sweep */
export const SLASH_HOLD_MS = 70;
export const SLASH_TRAIL_MS = 200;
export const SLASH_MS = SLASH_SWEEP_MS + SLASH_HOLD_MS + SLASH_TRAIL_MS + 50;

/** Moment the blade reaches the end of the swing (the hit lands): start of the hit-stop. */
export const SLASH_CONTACT_MS = SLASH_SWEEP_MS;

const spanOf = (p: SlashParams): number => (p.dir > 0 ? wrapAngle(p.to - p.from) : -wrapAngle(p.from - p.to));

/** Point on the swing's plane at angle a and radius r (continuous). */
export function slashPoint(p: SlashParams, a: number, r: number): Point {
  const sy = p.sy ?? 0.8;
  const rot = p.rot ?? 0;
  const lx = Math.cos(a) * r;
  const ly = Math.sin(a) * r * sy;
  return {
    x: p.centre.x + 0.5 + lx * Math.cos(rot) - ly * Math.sin(rot),
    y: p.centre.y + 0.5 + lx * Math.sin(rot) + ly * Math.cos(rot),
  };
}

export const slash: FxEffect<SlashParams> = {
  name: 'slash',
  durationMs: () => SLASH_MS,
  draw(target: PixelTarget, t: number, p: SlashParams) {
    if (t < 0 || t >= SLASH_MS) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const span = spanOf(p);
    const W = p.width ?? 9;
    const sy = p.sy ?? 0.8;
    const rot = p.rot ?? 0;
    const cx = p.centre.x + 0.5;
    const cy = p.centre.y + 0.5;
    const tTrail0 = SLASH_SWEEP_MS + SLASH_HOLD_MS;
    // ease-out cubic: at 60 fps the swing shows on ~3 frames (≈60 %, 90 %, 99 %) — fast, still readable
    const headU = outCubic(seg(t, 0, SLASH_SWEEP_MS));
    const tailU = smoothstep(seg(t, tTrail0, tTrail0 + SLASH_TRAIL_MS));
    const age = clamp01(t / (tTrail0 + SLASH_TRAIL_MS));
    const eat = seg(t, tTrail0 + 40, tTrail0 + SLASH_TRAIL_MS) * 1.15;

    const band = (radius: number, width: number, v0: number, v1: number, levelDrop: number, eatK: number) => {
      const from = p.from + span * v0;
      const vis = span * (v1 - v0);
      if (Math.abs(vis) < 0.02) return;
      arcBand(target, {
        cx,
        cy,
        radius,
        sy,
        rot,
        from,
        span: vis,
        // thin parts stay a solid 1-pixel line instead of breaking into dots
        width: (v) => {
          const w = width * Math.pow(Math.sin(Math.PI * Math.pow(v, 2.2)), 0.6) * (1 - 0.55 * tailU);
          return w < 0.35 ? 0 : Math.max(1.05, w);
        },
        paint: (q, v, x, y) => {
          if (eatK > 0 && noise2(x * 0.4, y * 0.4, seed) < eatK - v * 0.35) return 0;
          if (q < 0.22 && age < 0.45 && levelDrop === 0) return at(ramp, L.white);
          const ci = Math.round(q * 4.2 + age * 2.4 + (1 - v) * 0.9 + levelDrop);
          return at(ramp, Math.max(L.dark, L.white - ci));
        },
      });
    };

    // dotted residue where the tail has already passed
    if (tailU > 0) {
      for (let i = 0; i <= 64; i++) {
        const v = i / 64;
        if (v > tailU) break;
        const pt = slashPoint(p, p.from + span * v, p.radius - 0.5);
        const x = Math.floor(pt.x);
        const y = Math.floor(pt.y);
        const fade = 1 - seg(t, tTrail0, SLASH_MS) * (1.3 - v * 0.3);
        if (!checker(x, y) || !dither(x, y, fade)) continue;
        target.put(x, y, at(ramp, L.dim));
      }
    }

    // echo: inner, thinner, a step darker, 17 ms late
    const echoHead = outCubic(seg(t, 17, 17 + SLASH_SWEEP_MS));
    const echoTail = smoothstep(seg(t, tTrail0 - 20, tTrail0 + SLASH_TRAIL_MS - 40));
    if (echoHead > 0.05) band(p.radius * 0.78, Math.max(2, W * 0.4), 0.1 + 0.86 * echoTail, 0.1 + 0.86 * echoHead, 1, eat * 1.2);

    // main crescent
    band(p.radius, W, tailU, headU, 0, eat);

    // blade-tip sparkle: pops at contact, shrinks back
    const tipAge = t - SLASH_CONTACT_MS;
    if (tipAge >= 0 && tipAge < 220) {
      const tip = slashPoint(p, p.from + span, p.radius - 1);
      const arm = tipAge < 50 ? 5 * outBack(tipAge / 50, 2.4) : 5 * (1 - (tipAge - 50) / 170);
      if (arm >= 0.5) sparkle(target, tip.x, tip.y, arm, at(ramp, L.white), at(ramp, L.hot), at(ramp, L.bright));
    }

    // sparks off the tip along the swing's tangent
    if (tipAge >= 0) {
      const tip = slashPoint(p, p.from + span, p.radius - 1);
      const tangentA = p.from + span + (p.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      const tPt = slashPoint(p, tangentA, 1);
      const base = Math.atan2(tPt.y - (p.centre.y + 0.5), tPt.x - (p.centre.x + 0.5));
      for (let i = 0; i < 8; i++) {
        const life = randRange(120, 300, seed, 71, i);
        if (tipAge >= life) continue;
        const a = base + randRange(-0.6, 0.6, seed, 72, i);
        const v = randRange(0.1, 0.26, seed, 73, i);
        const d = v * tipAge * (1 - tipAge / (2.2 * life));
        const x = tip.x + Math.cos(a) * d;
        const y = tip.y + Math.sin(a) * d + 0.0004 * tipAge * tipAge;
        const q = tipAge / life;
        const hx = Math.floor(x);
        const hy = Math.floor(y);
        if (q > 0.7 && !dither(hx, hy, (1 - q) / 0.3)) continue;
        target.put(hx, hy, at(ramp, q < 0.4 ? L.white : L.hot));
        target.put(Math.floor(x - Math.cos(a)), Math.floor(y - Math.sin(a)), at(ramp, q < 0.5 ? L.bright : L.body));
      }
    }
  },
};
