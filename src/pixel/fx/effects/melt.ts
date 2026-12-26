/**
 * Melt (zombie): a defeated body goes soft and runs. From the crown down it turns to slime, streams run over what is still dry, and
 * the whole figure sinks into itself until it is a puddle; a few bubbles rise and burst. Nothing is cut off and nothing flies.
 *
 *   0 ──hold── white flash ──it runs down, crown → feet──▶ bodyMs ──the puddle lies, bubbles, and dries──▶ DEFEAT_MS
 *
 * draw(buf, t, params) is a pure function of its arguments; opaque whole pixels only.
 */
import { masked, type PixelTarget } from '../buffer';
import { at, fitRamp, L } from '../color';
import { TAU, bump, clamp01, inQuad, lerp, outCubic, seg, smoothstep } from '../ease';
import { noise2, rand01, randRange } from '../rng';
import type { FxEffect } from '../types';
import { DEFEAT_HOLD_MS, DEFEAT_MS, insideBounds, type DefeatParams } from './defeatCommon';
import { inked } from './enemy/brush';

const FLASH_END_MS = DEFEAT_HOLD_MS + 34;
/** the puddle has dried up here: a few specks are left to the end */
const DRY_MS = DEFEAT_MS - 130;

export const melt: FxEffect<DefeatParams> = {
  name: 'melt',
  durationMs: () => DEFEAT_MS,
  draw(buf: PixelTarget, t: number, p: DefeatParams) {
    if (t < 0 || t >= DEFEAT_MS) return;
    const { pixels, top, bottom } = p.body;
    if (t < DEFEAT_HOLD_MS) {
      for (const b of pixels) buf.put(b.x, b.y, b.c);
      return;
    }
    const ramp = fitRamp(p.ramp);
    if (t < FLASH_END_MS) {
      for (const b of pixels) buf.put(b.x, b.y, at(ramp, t < DEFEAT_HOLD_MS + 17 && !b.edge ? L.white : L.hot));
      return;
    }
    const seed = p.seed ?? 1;
    const air = masked(buf, insideBounds(p.bounds));
    const [left, right] = [Math.min(...pixels.map((b) => b.x)), Math.max(...pixels.map((b) => b.x))];
    const feet = pixels.filter((b) => b.y > bottom - 10);
    const middle = feet.reduce((n, b) => n + b.x, 0) / Math.max(1, feet.length);
    const height = Math.max(1, bottom - top + 1);
    const m = seg(t, FLASH_END_MS, p.bodyMs);

    // the puddle: grows while the body runs into it, then dries from its rim
    const grown = outCubic(seg(t, FLASH_END_MS + 30, p.bodyMs + 60)) * (1 - inQuad(seg(t, 430, DRY_MS)));
    const half = Math.max(0, (right - left) * 0.62 * grown);
    // what comes down between the legs heaps up before it spreads
    const mound = 0.17 * height * bump(t, lerp(FLASH_END_MS, p.bodyMs, 0.5), p.bodyMs + 45);
    const wobble = (x: number) => 1.6 * (noise2(x * 0.22, t * 0.006, seed + 4) - 0.5);
    const surface = (x: number) => {
      const d = Math.abs(x - middle) / Math.max(1, half);
      return d >= 1 ? 0 : Math.max(1, Math.round((5.2 * grown + mound + wobble(x)) * Math.sqrt(1 - d * d)));
    };
    // one rim around both, so the body and the puddle run into each other
    inked(air, at(ramp, L.shadow), (q) => {
      if (half > 1) {
        for (let x = Math.floor(middle - half); x <= middle + half; x++) {
          const deep = surface(x);
          for (let r = 0; r < deep; r++) q.put(x, bottom + 1 - r, at(ramp, r === deep - 1 ? (noise2(x * 0.3, 3, seed) > 0.62 ? L.hot : L.bright) : r > 1 ? L.body : L.dim));
        }
      }
      if (t >= p.bodyMs) return;
      // It sinks into itself: what is low keeps its height, what is high is pressed down onto it; nothing is taken away. The slime
      // starts on the crown and runs down in streams, and at the end there is nothing else.
      const room = 1.9 * height * (1 - m) ** 1.35;
      const dome = (x: number) => {
        const d = Math.min(1, Math.abs(x - middle) / (0.56 * (right - left + 1)));
        return lerp(1, 0.25 + 0.75 * Math.sqrt(1 - d * d) + 0.2 * (noise2(x * 0.2, 5, seed) - 0.5), smoothstep(m * 1.7));
      };
      const sunk = (x: number, h: number) => h / (1 + (h / Math.max(1.5, room * dome(x))) ** 4) ** 0.25;
      const front = (x: number) => top + height * (1.12 * m ** 1.1) + (4 + 26 * noise2(x * 0.42, 9, seed) ** 1.5) * smoothstep(m * 5);
      for (const b of pixels) {
        const y = bottom - Math.round(sunk(b.x, bottom - b.y));
        const dry = b.y - front(b.x);
        if (dry > 0) q.put(b.x, y, b.c);
        else {
          const run = noise2(b.x * 0.42, 9, seed);
          const wave = noise2(b.x * 0.3, (b.y - t * 0.05) * 0.2, seed + 8);
          q.put(b.x, y, at(ramp, dry > -2 || (b.edge && b.y < top + height * 0.4) ? L.hot : run > 0.66 ? L.bright : wave > 0.45 ? L.body : L.dim));
        }
      }
    });

    // bubbles rise out of the puddle, and burst
    for (let i = 0; i < 6; i++) {
      const born = randRange(170, 520, seed, i, 31);
      const life = randRange(110, 170, seed, i, 32);
      const u = (t - born) / life;
      if (u < 0 || u >= 1) continue;
      const cx = Math.round(middle + (rand01(seed, i, 33) - 0.5) * 1.3 * half);
      const cy = bottom - surface(cx) - Math.round(5 * u);
      const r = 1.4 + 1.7 * clamp01(u * 1.6);
      if (u < 0.72) {
        for (let a = 0; a < 16; a++) air.put(Math.round(cx + Math.cos((a / 16) * TAU) * r), Math.round(cy + Math.sin((a / 16) * TAU) * r), at(ramp, a > 9 && a < 14 ? L.white : L.bright));
      } else {
        const away = r + 5 * (u - 0.72);
        for (let a = 0; a < 5; a++) air.put(Math.round(cx + Math.cos((a / 5) * TAU - 0.6) * away), Math.round(cy + Math.sin((a / 5) * TAU - 0.6) * away), at(ramp, L.hot));
      }
    }
  },
};
