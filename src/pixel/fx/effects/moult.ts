/**
 * Moult: a defeated snake leaves nothing but its skin. From the head down the colour drains out of the body, scale by scale; what is left
 * is a pale empty skin of diamond scales. Nobody is in it any more: it goes narrow, winds and slumps, and the scales come off whole,
 * the head first, and drift away. The body is never cut and nothing glows.
 *
 *   0 ──hold (the sprite itself)── jolt ──the colour drains, head to tail──▶ empty skin slumps ──scales drift off──▶ MOULT_MS
 *
 * draw(buf, t, params) is a pure function of its arguments.
 */
import { masked, type PixelTarget } from '../buffer';
import { at, fitRamp, L, RAMPS, unpack } from '../color';
import { clamp01, lerp, seg, smoothstep } from '../ease';
import { rand01, randRange } from '../rng';
import type { FxEffect, Point } from '../types';
import { glyph } from './enemy/brush';
import { DEFEAT_HOLD_MS, insideBounds, type DefeatParams } from './defeatCommon';

const JOLT_END_MS = DEFEAT_HOLD_MS + 33;
/** The colour has drained down to the ground. */
const DRAINED_MS = 135;
const SLUMP_MS = [100, 270] as const;
/** The scales come off: the head begins, the coil on the ground ends. */
const SHED_MS = [140, 235] as const;
const MOULT_MS = 390;
/** Half the width of a diamond scale (px). */
const R = 4;
const SKIN = RAMPS.scales;
/** A loose scale, smaller and smaller. */
const FLAKES: readonly (readonly string[])[] = [['65', '5.'], ['.65', '654', '54.'], ['.665', '6654', '6544', '.44.']];

export const moult: FxEffect<DefeatParams> = {
  name: 'moult',
  durationMs: () => MOULT_MS,
  draw(buf: PixelTarget, t: number, p: DefeatParams) {
    if (t < 0 || t >= MOULT_MS) return;
    const { pixels, top, bottom } = p.body;
    if (t < DEFEAT_HOLD_MS) {
      for (const b of pixels) buf.put(b.x, b.y, b.c);
      return;
    }
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    if (t < JOLT_END_MS) {
      for (const b of pixels) buf.put(b.x, b.y, b.edge ? at(ramp, L.white) : b.c);
      return;
    }
    const inside = insideBounds(p.bounds);
    const air = masked(buf, (x, y) => y <= bottom && inside(x, y));
    const H = bottom - top + 1;
    const mid = pixels.reduce((n, b) => n + b.x, 0) / pixels.length;
    /** Where the empty skin has a place of the body at time q: narrower, lower, winding. */
    const slumped = (x: number, y: number, q: number): Point => {
      const slump = smoothstep(seg(q, SLUMP_MS[0], SLUMP_MS[1]));
      const up = bottom - y;
      const wind = Math.sin(up * 0.12 + q * 0.012) * 7 * slump * clamp01(up / 18);
      return { x: mid + (x - mid) * lerp(1, 0.5, slump) + wind, y: bottom - up * lerp(1, 0.5, slump) };
    };

    const cell = (x: number, y: number) => [Math.floor((x + y) / (2 * R)), Math.floor((x - y) / (2 * R))] as const;
    const rim = (x: number, y: number, [m, n]: readonly [number, number]) => x + y - 2 * R * m === 2 * R - 1 || x - y === 2 * R * n; // the lower edges of a scale
    const loose = new Map<string, { m: number; n: number; x: number; y: number; off: number }>();

    for (const b of pixels) {
      const [m, n] = cell(b.x, b.y); // the scale it belongs to
      const [sx, sy] = [R * (m + n + 1), R * (m - n)];
      const u = clamp01((sy - top) / H);
      const since = t - lerp(JOLT_END_MS, DRAINED_MS, u);
      if (since < 12) {
        // the edge of the change: a net of gold runs down
        buf.put(b.x, b.y, since >= 0 && rim(b.x, b.y, [m, n]) ? at(ramp, L.hot) : b.c);
        continue;
      }
      const off = lerp(SHED_MS[0], SHED_MS[1], u) + 25 * rand01(seed, 41, m, n);
      if (t >= off) {
        if (rand01(seed, 45, m, n) < 0.6) loose.set(`${m},${n}`, { m, n, x: sx, y: sy, off });
        continue;
      }
      const q = slumped(b.x, b.y, t);
      const [x, y] = [Math.round(q.x), Math.round(q.y)];
      const [r, g, bl] = unpack(b.c);
      const light = (0.3 * r + 0.59 * g + 0.11 * bl) / 255;
      const face = light > 0.4 ? L.white : light > 0.14 ? L.hot : L.bright;
      air.put(x, y, at(SKIN, rim(x, y, cell(x, y)) ? face - 1 : face));
    }

    for (const { m, n, x, y, off } of loose.values()) {
      const age = t - off;
      const left = 1 - age / randRange(50, 115, seed, 42, m, n);
      if (left <= 0) continue;
      const from = slumped(x, y, off);
      const gold = (m * 3 + n) % 5 === 0;
      glyph(
        air,
        Math.round(from.x + p.dir * age * randRange(0.04, 0.16, seed, 43, m, n) + 1.5 * Math.sin(age * 0.06 + m)),
        Math.round(from.y - age * randRange(0.02, 0.12, seed, 44, m, n)),
        FLAKES[Math.floor(left * 2.99)],
        gold ? { '4': at(ramp, L.body), '5': at(ramp, L.hot), '6': at(ramp, L.white) } : { '4': at(SKIN, L.bright), '5': at(SKIN, L.hot), '6': at(SKIN, L.white) },
      );
    }
  },
};
