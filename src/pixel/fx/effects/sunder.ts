/**
 * Sunder (chimera): the three beasts that were one body come apart. It flashes and turns into three shapes of light, each in its own
 * colour: the snake and the goat lift off, the lion they grew on stays. Then each peels and blows away in that colour (as in
 * disintegrate.ts, away from the player). Which pixel belongs to whom is read from the drawing: green is the snake, grey the goat.
 *
 *   0 ──hold── white flash ──the three shapes draw apart── each peels ──▶ bodyMs ──the last motes fly on──▶ DEFEAT_MS
 *
 * draw(buf, t, params) is a pure function of its arguments; opaque whole pixels only.
 */
import { masked, type PixelTarget } from '../buffer';
import type { SpriteBody } from '../body';
import { at, fitRamp, L, RAMPS, unpack, type Packed, type Ramp } from '../color';
import { clamp01, lerp, outCubic, seg } from '../ease';
import { noise2, rand01, randRange } from '../rng';
import type { FxEffect } from '../types';
import { DEFEAT_HOLD_MS, DEFEAT_MS, insideBounds, type DefeatParams } from './defeatCommon';

const FLASH_END_MS = DEFEAT_HOLD_MS + 34;
/** they are farthest apart here */
const APART_MS = 150;

const LION = 0;
const GOAT = 1;
const SNAKE = 2;

interface Beast {
  /** null: the effect's own ramp */
  ramp: Ramp | null;
  /** where it goes, px: away from the player and down */
  dx: number;
  dy: number;
  /**
   * when it starts to peel and when nothing of it is left: fractions of the time between the flash and bodyMs. Done well before
   * bodyMs: the dust of so large a body must have thinned out when the next enemy steps in.
   */
  peel: readonly [number, number];
}
const BEASTS: readonly Beast[] = [
  { ramp: null, dx: -4, dy: 0, peel: [0.26, 0.74] },
  { ramp: RAMPS.horn, dx: 10, dy: -8, peel: [0.44, 0.8] },
  { ramp: RAMPS.nature, dx: 12, dy: -3, peel: [0.36, 0.72] },
];

/** The beast a colour speaks for, or −1: too dark, or somebody's mouth, wing or outline. */
function voteOf(c: Packed): number {
  const [r, g, b] = unpack(c);
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
  if (hi < 34) return -1;
  if (g > r + 4 && g > b + 14) return SNAKE;
  if (hi - lo < 0.43 * hi) return GOAT; // its coat is a greyish tan (up to 0.41), the lion's hide is 0.5 and more
  return r > b + 20 ? LION : -1;
}

interface Part {
  who: number;
  /** level on its ramp: how light the drawing is here */
  level: number;
}

/** Whose each pixel is: the colours around it decide, and where on the body it is (the iron mace in front is not the goat). */
const known = new WeakMap<SpriteBody, Map<1 | -1, Part[]>>();
function partsOf(body: SpriteBody, dir: 1 | -1): Part[] {
  const cached = known.get(body)?.get(dir);
  if (cached) return cached;
  const { pixels, top, bottom } = body;
  const [x0, x1] = [Math.min(...pixels.map((b) => b.x)), Math.max(...pixels.map((b) => b.x))];
  const votes = new Map(pixels.map((b) => [b.y * 4096 + b.x, voteOf(b.c)]));
  const parts = pixels.map((b): Part => {
    const front = (dir > 0 ? b.x - x0 : x1 - b.x) / Math.max(1, x1 - x0);
    const down = (b.y - top) / Math.max(1, bottom - top);
    const score = [2, down < 0.72 && front > 0.5 ? 0 : -99, down < 0.14 && front > 0.5 ? 40 : down < 0.4 && front > 0.5 ? 1 : -99]; // nothing but the snake reaches the top: its red mouth too
    for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
      const v = votes.get((b.y + y) * 4096 + b.x + x) ?? -1;
      if (v >= 0) score[v] += v === SNAKE ? 2 : 1;
    }
    const [r, g, bl] = unpack(b.c);
    const light = (0.3 * r + 0.59 * g + 0.11 * bl) / 255;
    return { who: score.indexOf(Math.max(...score)), level: Math.min(L.white, Math.max(L.dim, Math.floor(1.6 + light * 7))) };
  });
  known.set(body, (known.get(body) ?? new Map<1 | -1, Part[]>()).set(dir, parts));
  return parts;
}

export const sunder: FxEffect<DefeatParams> = {
  name: 'sunder',
  durationMs: () => DEFEAT_MS,
  draw(buf: PixelTarget, t: number, p: DefeatParams) {
    if (t < 0 || t >= DEFEAT_MS) return;
    const { pixels, top, bottom } = p.body;
    if (t < DEFEAT_HOLD_MS) {
      for (const b of pixels) buf.put(b.x, b.y, b.c);
      return;
    }
    const seed = p.seed ?? 1;
    const height = Math.max(1, bottom - top + 1);
    const ramps = BEASTS.map((b) => b.ramp ?? fitRamp(p.ramp));
    const parts = partsOf(p.body, p.dir);
    if (t < FLASH_END_MS) {
      pixels.forEach((b, i) => buf.put(b.x, b.y, at(ramps[parts[i].who], t < DEFEAT_HOLD_MS + 17 && !b.edge ? L.white : L.hot)));
      return;
    }

    const air = masked(buf, insideBounds(p.bounds));
    const total = p.bodyMs - FLASH_END_MS;
    const far = (ms: number) => outCubic(seg(ms, FLASH_END_MS - 14, APART_MS));
    const loose: { i: number; age: number; x: number; y: number; ramp: Ramp }[] = [];
    // the lion first, the goat over it, the snake on top; under the two that lift off the lion is whole
    for (const who of [LION, GOAT, SNAKE]) {
      const { dx, dy, peel } = BEASTS[who];
      const ramp = ramps[who];
      pixels.forEach((b, i) => {
        const under = who === LION && parts[i].who !== LION;
        if (parts[i].who !== who && !(under && b.y > top + height * 0.3)) return;
        const u = (b.y - top) / height;
        const key = u * 0.74 + 0.13 * rand01(seed, b.x, b.y, 3) + 0.13 * noise2(b.x * 0.3, 7, seed);
        const goes = FLASH_END_MS + total * lerp(peel[0], peel[1], clamp01(key));
        const k = far(Math.min(t, goes));
        const [x, y] = [b.x + p.dir * Math.round(dx * k), b.y + Math.round(dy * k)];
        if (t >= goes) {
          if (!under) loose.push({ i, age: t - goes, x, y, ramp });
          return;
        }
        const wait = goes - t;
        air.put(x, y, at(ramp, wait < 8 ? L.white : wait < 18 ? L.hot : under ? L.dim : parts[i].level));
      });
    }

    loose.sort((m, n) => n.age - m.age || m.i - n.i);
    for (const { i, age, x: bx, y: by, ramp } of loose) {
      const flies = rand01(seed, i, 11) < 0.2;
      const wanted = flies ? randRange(260, 500, seed, i, 12) : randRange(16, 60, seed, i, 12);
      const life = Math.min(wanted, DEFEAT_MS - 8 - (t - age));
      if (age >= life) continue;
      const s = age / 1000;
      const drag = (1 - Math.exp(-9 * s)) / 9;
      const gust = s - drag;
      const swirl = noise2(bx * 0.09, by * 0.09, seed + 5) - 0.5;
      const x = Math.floor(bx + 0.5 + p.dir * (randRange(30, 130, seed, i, 13) * drag + (90 + 110 * swirl) * gust));
      const y = Math.floor(by + 0.5 + randRange(-90, 10, seed, i, 14) * drag + (-46 + 150 * swirl) * gust);
      const u = age / life;
      if (!flies) {
        air.put(x, y, at(ramp, age < 16 ? L.white : u < 0.6 ? L.bright : L.dim));
        continue;
      }
      const level = age < 30 ? L.white : u < 0.28 ? L.hot : u < 0.5 ? L.bright : u < 0.72 ? L.body : L.dim;
      air.put(x, y, at(ramp, level));
      if (i % 5 === 0 && u < 0.45) for (const [ax, ay] of [[1, 0], [0, 1], [1, 1]]) air.put(x + ax, y + ay, at(ramp, ay ? Math.max(L.dark, level - 1) : level));
    }
  },
};
