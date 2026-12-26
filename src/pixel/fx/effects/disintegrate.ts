/**
 * Disintegrate: a defeated enemy flashes white, then peels away from the head down; every pixel that lets go flares
 * up, streams off on the wind (away from the player), cools down the ramp and is gone.
 *
 * Adapted from pixelfx, src/fx/spawn/disintegrate.js (MIT License, Copyright (c) 2026 Patch, Copyright (c) 2026
 * Hugo Duprez; full text in THIRD_PARTY_NOTICES.md at the root). Kept: the ragged top-down front, the white flash and the
 * white-hot → cooling motes. Rewritten: motion is closed-form in the pixel's age (no particle state), opaque whole
 * pixels only (no glow, no light, no alpha), and the length fits the game's pace.
 *
 *   0 ──hold (the sprite itself)── flash ──peel, head → feet──▶ bodyMs ──the last motes fly on──▶ DEFEAT_MS
 *
 * draw(buf, t, params) is a pure function of its arguments.
 */
import { masked, type PixelTarget } from '../buffer';
import type { BodyPixel } from '../body';
import { at, fitRamp, L } from '../color';
import { clamp01, lerp } from '../ease';
import { noise2, rand01, randRange } from '../rng';
import type { FxEffect } from '../types';
import { DEFEAT_HOLD_MS, DEFEAT_MS, insideBounds, type DefeatParams } from './defeatCommon';

/** The whole body is white until here (three frames at 60 fps after the hold). */
export const FLASH_END_MS = DEFEAT_HOLD_MS + 50;

/** When a pixel lets go: row by row from the crown, a ragged front, the rim a beat before the middle. */
function releaseMs(b: BodyPixel, p: DefeatParams, height: number): number {
  const seed = p.seed ?? 1;
  const u = (b.y - p.body.top) / height;
  const key = u * 0.8 + 0.12 * rand01(seed, b.x, b.y, 3) + 0.11 * noise2(b.x * 0.3, 7, seed) - (b.edge ? 0.03 : 0);
  return lerp(FLASH_END_MS, p.sparse ? lerp(FLASH_END_MS, p.bodyMs, 0.76) : p.bodyMs, clamp01(key));
}

export const disintegrate: FxEffect<DefeatParams> = {
  name: 'disintegrate',
  durationMs: () => DEFEAT_MS,
  draw(buf: PixelTarget, t: number, p: DefeatParams) {
    if (t < 0 || t >= DEFEAT_MS) return;
    const ramp = fitRamp(p.ramp);
    const { pixels, top, bottom } = p.body;
    if (t < DEFEAT_HOLD_MS) {
      for (const b of pixels) buf.put(b.x, b.y, b.c);
      return;
    }
    if (t < FLASH_END_MS) {
      for (const b of pixels) buf.put(b.x, b.y, at(ramp, b.edge ? L.hot : L.white));
      return;
    }
    const seed = p.seed ?? 1;
    const height = Math.max(1, bottom - top + 1);
    const air = masked(buf, insideBounds(p.bounds));

    // what is still standing; the pixels about to let go light up first
    const loose: { b: BodyPixel; i: number; age: number }[] = [];
    for (let i = 0; i < pixels.length; i++) {
      const b = pixels[i];
      const wait = releaseMs(b, p, height) - t;
      if (wait <= 0) loose.push({ b, i, age: -wait });
      else buf.put(b.x, b.y, wait < 8 ? at(ramp, L.white) : wait < 18 ? at(ramp, L.hot) : b.c);
    }

    // the motes: the longest in the air first, so the fresh bright ones are on top
    loose.sort((m, n) => n.age - m.age || m.i - n.i);
    for (const { b, i, age } of loose) {
      // two thirds only flare and go out where they were; the rest are carried off
      const flies = rand01(seed, i, 11) < (p.sparse ? 0.2 : 0.36);
      const wanted = flies ? randRange(280, 520, seed, i, 12) : randRange(16, p.sparse ? 60 : 90, seed, i, 12);
      const life = Math.min(wanted, DEFEAT_MS - 8 - (t - age));
      if (age >= life) continue;
      const s = age / 1000;
      const drag = (1 - Math.exp(-9 * s)) / 9; // seconds of travel left of the first push
      const gust = s - drag; // seconds of travel on the wind
      // neighbours share the swirl, so the motes leave in sheets
      const swirl = noise2(b.x * 0.09, b.y * 0.09, seed + 5) - 0.5;
      const dx = randRange(30, 130, seed, i, 13) * drag + (90 + 110 * swirl) * gust;
      const dy = randRange(-90, 10, seed, i, 14) * drag + (-46 + 150 * swirl) * gust;
      const x = Math.floor(b.x + 0.5 + p.dir * dx);
      const y = Math.floor(b.y + 0.5 + dy);
      const u = age / life;
      if (!flies) {
        air.put(x, y, at(ramp, age < 16 ? L.white : u < 0.6 ? L.bright : L.dim));
        continue;
      }
      const level = age < 30 ? L.white : u < 0.28 ? L.hot : u < 0.48 ? L.bright : u < 0.68 ? L.body : u < 0.86 ? L.dim : L.dark;
      // a darker pixel trails behind it
      if (s > 0.04 && u < 0.7) air.put(x - p.dir, y + (swirl < 0 ? 1 : 0), at(ramp, Math.max(L.dark, level - 2)));
      air.put(x, y, at(ramp, level));
      // some let go as a 2×2 flake before it falls apart
      if (i % 5 === 0 && u < 0.45) {
        air.put(x + 1, y, at(ramp, level));
        air.put(x, y + 1, at(ramp, Math.max(L.dark, level - 1)));
        air.put(x + 1, y + 1, at(ramp, Math.max(L.dark, level - 1)));
      }
    }
  },
};
