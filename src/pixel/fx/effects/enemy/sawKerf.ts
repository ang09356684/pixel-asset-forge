/**
 * boar, who draws a broad cleaver back past his belly, cuts level at the waist and then saws with both hands.
 *
 * - sawSweep, the way of the cleaver: one dead level streak, smooth on top, a row of small even saw teeth below. No arc (goblin_2 has
 *   the sickle with thorns), nothing on the ground (ogre), not slanting up (chimera). It runs out 70 ms after the hit.
 * - sawKerf, the hit: a white saw line, then a narrow level slit in the shape of the teeth across the waist. It moves with the blade: pulled,
 *   pushed, pulled; every stroke throws one spray of iron sparks out of the end the teeth come from. No blood.
 *
 * Measured on the attack drawings: the strike reaches 55 and its blade lies level, so the streak and the saw line are at the height of its
 * tip. STROKES follows the drawings after the hit (strike 90, both hands pull 90, push 70, pull 100 ms): change them together.
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L } from '../../color';
import { clamp01, lerp, outCubic, seg, smoothstep } from '../../ease';
import { linePixels } from '../../raster';
import { rand01, randRange } from '../../rng';
import type { FxEffect } from '../../types';
import { SLASH_CONTACT_MS, SLASH_SWEEP_MS } from '../slash';
import { inked } from './brush';
import type { CutParams } from './meleeCuts';
import type { BlowParams } from './meleeHits';

/** The streak (sprite px): from behind his front hip to a little past the end of the blade; 0 = the tip on the hit drawing. */
const STREAK = { back: -46, past: 6, thick: 4 } as const;
/** One saw tooth: how wide and how deep. Small and even, like a tool. */
const TOOTH = { wide: 6, deep: 4 } as const;
const GONE_MS = SLASH_CONTACT_MS + 70;

/** How far a row of saw teeth hangs down at s (px along the blade): steep in front, slanting behind. */
const teeth = (s: number, wide: number, deep: number) => deep * ((((s / wide) % 1) + 1) % 1);

export const sawSweep: FxEffect<CutParams> = {
  name: 'saw-sweep',
  durationMs: () => GONE_MS,
  draw(target: PixelTarget, t: number, p: CutParams) {
    if (t < 0 || t >= GONE_MS) return;
    const ramp = fitRamp(p.ramp);
    const f = p.hit.x < p.centre.x ? -1 : 1;
    const long = STREAK.past - STREAK.back;
    const head = long * outCubic(seg(t, 0, SLASH_SWEEP_MS));
    const tail = long * 0.96 * smoothstep(seg(t, SLASH_CONTACT_MS - 5, GONE_MS));
    const cool = t < SLASH_CONTACT_MS + 20 ? 0 : 1;
    inked(target, at(ramp, L.shadow), (b) => {
      for (let s = Math.ceil(tail); s < head; s++) {
        const u = s / long;
        // thin where it comes from, full at the blade, cut off at a slant like the cleaver's front end
        const full = clamp01((u - 0.02) / 0.4) ** 0.7;
        const cut = Math.max(0, 5 - (head - s)) * 1.6;
        const under = STREAK.thick * full + teeth(-s, TOOTH.wide, TOOTH.deep) * full - cut;
        for (let y = 0; y <= Math.max(0, under); y++) {
          const level = y < 1 ? L.white : y < STREAK.thick * full * 0.55 ? L.hot : y < STREAK.thick * full ? L.bright : L.white;
          b.put(p.hit.x + f * (STREAK.back + s), p.hit.y - 1 + y, at(ramp, level - cool));
        }
      }
    });
  },
};

/** The strokes after the hit: from, to (ms after contact), which way (−1 = back to him), sparks. */
const STROKES = [
  { from: 26, to: 86, way: 1, sparks: 12 },
  { from: 90, to: 172, way: -1, sparks: 18 },
  { from: 180, to: 244, way: 1, sparks: 13 },
  { from: 250, to: 330, way: -1, sparks: 14 },
] as const;
const KERF = { half: 16, pull: 5 } as const;
const ZIGZAG = { wide: 8, high: 4 } as const;
const HERO_MS = 30;
const SHUT_MS = 330;
const KERF_MS = 440;
const GRAVITY = 0.00042;
/** Behind the target the stage ends 37 px from the hit (bard): sparks on that side run out of speed within this many px. */
const BEHIND = 21;

/** Where the slit is (px towards the target's back): in at the hit, back, in, back. */
function pushed(t: number): number {
  let x = 0;
  for (const s of STROKES) x = lerp(x, s.way > 0 ? KERF.pull * 0.4 : -KERF.pull, smoothstep(seg(t, s.from, s.to)));
  return x;
}

export const sawKerf: FxEffect<BlowParams> = {
  name: 'saw-kerf',
  durationMs: () => KERF_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= KERF_MS) return;
    const ramp = fitRamp(p.ramp);
    const k = p.size ?? 1;
    const seed = p.seed ?? 1;
    const f = p.forward;
    const [cx, cy] = [p.at.x, p.at.y];

    if (t < HERO_MS) {
      const half = (t < 15 ? 0.7 : 1) * KERF.half * k;
      inked(target, at(ramp, L.dim), (b) => {
        for (let x = -Math.round(half); x <= half; x++) {
          const thin = 1 - (Math.abs(x) / half) ** 3;
          const under = (1.5 + teeth(-x, 5, 3)) * thin;
          for (let y = -Math.round(1.4 * thin); y <= under; y++) b.put(cx + x, cy + y, at(ramp, L.white));
        }
        b.put(cx, cy, at(ramp, L.white));
      });
      return;
    }

    if (t < SHUT_MS) {
      const shut = smoothstep(seg(t, 250, SHUT_MS));
      const half = KERF.half * k * (1 - 0.65 * shut);
      const dx = Math.round(f * pushed(t) * k);
      // the player flashes white for the first 120 ms: orange from the start, white would be lost on him
      const warm = t < 90 ? L.hot : L.bright;
      inked(target, at(ramp, L.shadow), (b) => {
        for (let x = -Math.round(half); x <= half; x++) {
          // one line up and down like the marks of a saw: dark above, its lower lip still hot
          const thin = 1 - (Math.abs(x) / (half + 0.5)) ** 4;
          const wave = Math.abs((((x / ZIGZAG.wide) % 1) + 1) % 1 - 0.5) * 2;
          const y0 = Math.round((wave * ZIGZAG.high - 3) * thin);
          const deep = Math.round((shut < 0.5 ? 2 : 1) * thin);
          for (let y = 0; y < deep; y++) b.put(cx + dx + x, cy + y0 + y, at(ramp, L.shadow));
          b.put(cx + dx + x, cy + y0 + deep, at(ramp, warm));
          if (thin > 0.2) b.put(cx + dx + x, cy + y0 + deep + 1, at(ramp, shut < 0.5 ? warm : warm - 1));
          if (thin > 0.4 && shut < 0.5) b.put(cx + dx + x, cy + y0 + deep + 2, at(ramp, warm - 1));
        }
      });
    }

    // sparks: one spray a stroke, out of the end the teeth run towards, low and flat; short streaks that cool as they fall. Strong orange
    // from the start (pale ones are lost on a white robe) and no rim (it makes one lump of them)
    STROKES.forEach((s, n) => {
      const way = f * s.way;
      const mouth = { x: cx + way * (KERF.half - 3) * k, y: cy + 1 };
      for (let i = 0; i < s.sparks; i++) {
        const id = n * 20 + i;
        const born = s.from + ((s.to - s.from) * 0.7 * i) / s.sparks;
        const life = randRange(80, 135, seed, 41, id);
        const age = t - born;
        if (age < 0 || age >= life) continue;
        const a = randRange(-0.75, 0.6, seed, 42, id);
        const v = randRange(0.14, 0.36, seed, 43, id) * k;
        const far = (ms: number) => (s.way > 0 ? BEHIND * (1 - Math.exp((-Math.cos(a) * v * ms) / BEHIND)) : Math.cos(a) * v * ms);
        const where = (ms: number) => ({ x: mouth.x + way * far(ms), y: Math.min(mouth.y + Math.sin(a) * v * ms + GRAVITY * ms * ms, (p.groundY ?? Infinity) - 1) });
        const [q, was] = [where(age), where(Math.max(0, age - (rand01(seed, 44, id) < 0.4 ? 26 : 16)))];
        const cool = age < life * 0.65 ? 0 : 1;
        const px = linePixels(Math.floor(was.x), Math.floor(was.y), Math.floor(q.x), Math.floor(q.y));
        px.forEach(([x, y], j) => target.put(x, y, at(ramp, (j > px.length * 0.5 ? L.bright : L.body) - cool)));
        if (!cool && i % 2 === 0) for (const [x, y] of [[0, 1], [way, 0], [way, 1]]) target.put(Math.floor(q.x) + x, Math.floor(q.y) + y, at(ramp, L.bright));
      }
    });
  },
};
