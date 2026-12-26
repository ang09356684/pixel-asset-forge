/**
 * Burn: an ember seam lights at a defeated enemy's feet and climbs the body. Above the seam the body scorches black,
 * at the seam small flames lick up, below it there is only falling ash and rising sparks.
 *
 * Adapted from pixelfx, src/fx/spawn/dissolve-burn.js (MIT License, Copyright (c) 2026 Patch, Copyright (c) 2026
 * Hugo Duprez; full text in THIRD_PARTY_NOTICES.md at the root). Kept: the ragged bottom-up front, the white-hot seam, the
 * scorched band above it and what a burnt pixel turns into. Rewritten: motion is closed-form in the pixel's age (no
 * particle state), opaque whole pixels only (no glow, no light, no smoke, no blended colours), and the length fits
 * the game's pace.
 *
 *   0 ──hold (the sprite itself)──the seam climbs, feet → head──▶ bodyMs ──ash settles, sparks go out──▶ DEFEAT_MS
 *
 * draw(buf, t, params) is a pure function of its arguments.
 */
import { masked, type PixelTarget } from '../buffer';
import type { BodyPixel } from '../body';
import { at, fitRamp, L, RAMPS, unpack, type Packed } from '../color';
import { clamp01, lerp } from '../ease';
import { hash32, noise2, rand01, randRange } from '../rng';
import type { FxEffect } from '../types';
import { DEFEAT_HOLD_MS, DEFEAT_MS, insideBounds, type DefeatParams } from './defeatCommon';

/** Flames and live sparks change shape this often (two frames at 60 fps). */
const FLICKER_MS = 33;

/** When a pixel burns away: row by row from the feet, a ragged, licking front, the rim a beat early. */
function burntMs(b: BodyPixel, p: DefeatParams, height: number): number {
  const seed = p.seed ?? 1;
  const u = (p.body.bottom - b.y) / height;
  const key = u * 0.84 + 0.06 * rand01(seed, b.x, b.y, 3) + 0.13 * noise2(b.x * 0.28, 4, seed) - (b.edge ? 0.02 : 0);
  return lerp(DEFEAT_HOLD_MS, p.bodyMs, clamp01(key));
}

/** Scorched, but still that pixel: three near-blacks picked by its own brightness, so the figure stays readable. */
function charred(c: Packed, ash: readonly Packed[]): Packed {
  const [r, g, b] = unpack(c);
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  return at(ash, lum < 45 ? L.shadow : lum < 120 ? L.dark : L.dim);
}

export const burn: FxEffect<DefeatParams> = {
  name: 'burn',
  durationMs: () => DEFEAT_MS,
  draw(buf: PixelTarget, t: number, p: DefeatParams) {
    if (t < 0 || t >= DEFEAT_MS) return;
    const { pixels, top, bottom } = p.body;
    if (t < DEFEAT_HOLD_MS) {
      for (const b of pixels) buf.put(b.x, b.y, b.c);
      return;
    }
    const ramp = fitRamp(p.ramp);
    const ash = fitRamp(p.ash ?? RAMPS.ash);
    const seed = p.seed ?? 1;
    const height = Math.max(1, bottom - top + 1);
    const beat = Math.floor(t / FLICKER_MS);
    const air = masked(buf, insideBounds(p.bounds));

    const burnt: { b: BodyPixel; i: number; age: number }[] = [];
    const seam: { b: BodyPixel; i: number }[] = [];
    for (let i = 0; i < pixels.length; i++) {
      const b = pixels[i];
      const gone = burntMs(b, p, height);
      const wait = gone - t;
      if (wait <= 0) {
        burnt.push({ b, i, age: -wait });
        continue;
      }
      let c: Packed;
      if (wait < 9) c = at(ramp, rand01(seed, i, beat, 21) < 0.4 ? L.white : L.hot);
      else if (wait < 19) c = at(ramp, rand01(seed, i, beat, 22) < 0.5 ? L.hot : L.bright);
      else if (wait < 28) c = at(ramp, rand01(seed, i, beat, 23) < 0.5 ? L.body : L.dim);
      else {
        // the scorch runs well ahead of the seam: the whole upper body is black before it gets there
        const scorch = lerp(DEFEAT_HOLD_MS, gone, 0.3 + 0.12 * rand01(seed, i, 24));
        if (t < scorch) c = b.c;
        else if (t < scorch + 16) c = at(ramp, L.dark);
        else c = rand01(seed, i, 25) < 0.05 && hash32(seed, i, beat) % 3 !== 0 ? at(ramp, L.dim) : charred(b.c, ash);
      }
      buf.put(b.x, b.y, c);
      if (wait < 14) seam.push({ b, i });
    }

    // what a burnt pixel leaves: ash that sifts down, a spark that rises, or nothing but a last flicker
    burnt.sort((m, n) => n.age - m.age || m.i - n.i);
    for (const { b, i, age } of burnt) {
      const kind = rand01(seed, i, 31);
      const left = DEFEAT_MS - 8 - (t - age);
      const s = age / 1000;
      if (kind < 0.34) {
        const life = Math.min(randRange(280, 640, seed, i, 32), left);
        if (age >= life) continue;
        const u = age / life;
        const fall = randRange(26, 60, seed, i, 33) * s + randRange(60, 150, seed, i, 34) * s * s;
        const sway = Math.sin(age / randRange(50, 90, seed, i, 35) + i) * Math.min(2.2, s * 9);
        const y = Math.min(bottom, Math.floor(b.y + 0.5 + fall)); // it settles on the ground line
        const level = age < 50 ? -1 : u < 0.4 ? L.hot : u < 0.65 ? L.bright : u < 0.85 ? L.body : L.dim;
        air.put(Math.floor(b.x + 0.5 + p.dir * 16 * s + sway), y, level < 0 ? at(ramp, L.body) : at(ash, level));
      } else if (kind < 0.46) {
        const life = Math.min(randRange(240, 520, seed, i, 32), left);
        if (age >= life) continue;
        const u = age / life;
        const rise = randRange(26, 80, seed, i, 33) * s;
        const sway = Math.sin(age / randRange(45, 80, seed, i, 35) + i) * Math.min(2.5, s * 12);
        const x = Math.floor(b.x + 0.5 + p.dir * randRange(8, 46, seed, i, 34) * s + sway);
        const y = Math.floor(b.y + 0.5 - rise);
        const level = u < 0.2 ? L.white : u < 0.45 ? L.hot : u < 0.65 ? L.bright : u < 0.85 ? L.body : L.dim;
        air.put(x, y, at(ramp, level));
        if (u < 0.45) air.put(x, y + 1, at(ramp, level - 2));
      } else if (age < 45) {
        air.put(b.x, Math.floor(b.y + 0.5 - age / 14), at(ramp, age < 18 ? L.bright : age < 32 ? L.body : L.dim));
      }
    }

    // flames licking up from the seam over the scorched body
    for (const { b } of seam) {
      if (rand01(seed, b.x, beat, 41) > 0.3) continue;
      const h = Math.round(randRange(3, 9.5, seed, b.x, beat, 42));
      const lean = rand01(seed, b.x, beat, 43) < 0.5 ? 0 : p.dir;
      for (let k = 0; k < h; k++) {
        const v = k / h;
        const x = b.x + (v > 0.6 ? lean : 0);
        air.put(x, b.y - k, at(ramp, v < 0.25 ? L.white : v < 0.5 ? L.hot : v < 0.75 ? L.bright : L.body));
        if (v < 0.4) air.put(x + 1, b.y - k, at(ramp, L.bright));
      }
    }
  },
};
