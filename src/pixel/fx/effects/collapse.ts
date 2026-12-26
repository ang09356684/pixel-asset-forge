/**
 * Collapse: a defeated heavy body splits along bright cracks into a dozen big pieces, and they come down where they stood: the legs
 * give way, the shoulders follow. Each piece bursts on the ground into stones and rolling dust.
 *
 *   0 ──hold (the sprite itself)── cracks ──the pieces fall, low ones land first──▶ bodyMs ──stones lie, dust settles──▶ DEFEAT_MS
 *
 * draw(buf, t, params) is a pure function of its arguments. The pieces are the sprite's own pixels; turned pieces are sampled, never
 * blended.
 */
import { masked, type PixelTarget } from '../buffer';
import { at, fitRamp, L, type Packed } from '../color';
import { clamp01, lerp, outCubic, seg } from '../ease';
import { noise2, rand01, randRange } from '../rng';
import type { FxEffect } from '../types';
import { crumbling, dustPuff, glyph, inked, palette, STONES } from './enemy/brush';
import { DEFEAT_HOLD_MS, DEFEAT_MS, insideBounds, type DefeatParams } from './defeatCommon';

/** The cracks are lit until here (two frames at 60 fps after the hold), then the pieces come loose. */
export const CRACK_END_MS = DEFEAT_HOLD_MS + 33;
/** A piece that has landed is pressed flat in this time. */
const CRUSH_MS = 30;
/** Pieces that already stand on the ground hold this long before the weight above crushes them. */
const LEGS_MS = 55;
/** Size of a piece (sprite px). */
const PIECE = { w: 21, h: 18 } as const;
/** A piece smaller than this many pixels is none of its own. */
const CRUMB = 70;
/** What a big piece leaves: blocks with flat, broken faces, lit from the upper left (glyphs; the small stones are STONES). */
const BLOCKS: readonly (readonly string[])[] = [
  ['...333333...', '.3344444332.', '334444333322', '333333322221', '222222222111', '.1222211111.'],
  ['.....33..', '...33443.', '..344433.', '.34443322', '.33433322', '334333221', '233322211', '.22221111'],
  ['..33333...', '.344443322', '3444433322', '3333332221', '.222222111', '...1111...'],
];
/** px/ms² of the stones that jump up */
const STONE_G = 0.00116;

interface Piece {
  /** cells of the sprite: colour, 0 = not part of this piece */
  readonly px: Uint32Array;
  /** 1 = lies on a break */
  readonly broken: Uint8Array;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly area: number;
  readonly loose: number;
  readonly lands: number;
  /** rows down to the ground */
  readonly drop: number;
  readonly drift: number;
  readonly turn: number;
}

/** How the body breaks: the same for the whole effect, so it is worked out once per set of parameters. */
const plans = new WeakMap<DefeatParams, readonly Piece[]>();

function breakUp(p: DefeatParams): readonly Piece[] {
  const known = plans.get(p);
  if (known) return known;
  const seed = p.seed ?? 1;
  const { pixels, top, bottom } = p.body;
  let [left, right] = [Infinity, -Infinity];
  for (const b of pixels) [left, right] = [Math.min(left, b.x), Math.max(right, b.x)];
  const [W, H] = [right - left + 1, bottom - top + 1];
  const [cols, rows] = [Math.max(2, Math.round(W / PIECE.w)), Math.max(2, Math.round(H / PIECE.h))];
  const cores = Array.from({ length: cols * rows }, (_, i) => ({
    x: left + (((i % cols) + randRange(0.2, 0.8, seed, 71, i)) * W) / cols,
    y: top + ((Math.floor(i / cols) + randRange(0.2, 0.8, seed, 72, i)) * H) / rows,
  }));
  const owner = new Int16Array(W * H).fill(-1);
  for (const b of pixels) {
    // the breaks are jagged: the place that is asked for is pushed about by noise
    const x = b.x + 6 * (noise2(b.x * 0.22, b.y * 0.22, seed + 1) - 0.5);
    const y = b.y + 6 * (noise2(b.x * 0.22, b.y * 0.22, seed + 2) - 0.5);
    let best = Infinity;
    cores.forEach((c, i) => {
      const d = (c.x - x) ** 2 + (c.y - y) ** 2;
      if (d < best) [best, owner[(b.y - top) * W + b.x - left]] = [d, i];
    });
  }
  // crumbs join the piece whose core is nearest
  const size = cores.map((_, i) => owner.reduce((n, o) => n + (o === i ? 1 : 0), 0));
  const into = cores.map((c, i) => {
    if (size[i] >= CRUMB) return i;
    let best = i;
    cores.forEach((_, j) => {
      const d = (k: number) => (k === i ? Infinity : (cores[k].x - c.x) ** 2 + (cores[k].y - c.y) ** 2);
      if (size[j] >= CRUMB && d(j) < d(best)) best = j;
    });
    return best;
  });
  owner.forEach((o, k) => (owner[k] = o < 0 ? o : into[o]));
  const own = (x: number, y: number) => (x >= left && x <= right && y >= top && y <= bottom ? owner[(y - top) * W + x - left] : -1);
  const parts = cores.map((_, i) => pixels.filter((b) => own(b.x, b.y) === i)).filter((l) => l.length > 0);
  const boxes = parts.map((l) => {
    const xs = l.map((b) => b.x);
    const ys = l.map((b) => b.y);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return { x, y, w: Math.max(...xs) - x + 1, h: Math.max(...ys) - y + 1 };
  });
  const highest = Math.max(1, ...boxes.map((b) => bottom - (b.y + b.h - 1)));
  // the last piece is down and flat a frame before bodyMs, however tall the body is
  const LATE = 44;
  const fallMs = p.bodyMs - 17 - CRUSH_MS - CRACK_END_MS - LATE;
  const pieces = parts.map((l, i): Piece => {
    const box = boxes[i];
    const px = new Uint32Array(box.w * box.h);
    const broken = new Uint8Array(box.w * box.h);
    for (const b of l) {
      const k = (b.y - box.y) * box.w + b.x - box.x;
      const me = own(b.x, b.y);
      px[k] = b.c;
      broken[k] = [own(b.x - 1, b.y), own(b.x + 1, b.y), own(b.x, b.y - 1), own(b.x, b.y + 1)].some((o) => o >= 0 && o !== me) ? 1 : 0;
    }
    const drop = bottom - (box.y + box.h - 1);
    // the legs first, the rest in no order at all: the pieces come apart in the air
    const loose = CRACK_END_MS + (drop < 4 ? 0 : LATE * rand01(seed, 73, i));
    const side = (box.x + box.w / 2 - (left + right) / 2) / (W / 2); // −1 … 1
    return {
      ...box, px, broken, drop, loose,
      area: l.length,
      lands: loose + Math.max(LEGS_MS, fallMs * Math.sqrt(drop / highest)),
      drift: side * (6 + 11 * (drop / highest)) + p.dir * 3 + randRange(-4, 4, seed, 74, i),
      turn: drop < 4 ? 0 : randRange(0.35, 1, seed, 75, i) * (side + randRange(-0.3, 0.3, seed, 76, i) < 0 ? -1 : 1),
    };
  });
  plans.set(p, pieces);
  return pieces;
}

export const collapse: FxEffect<DefeatParams> = {
  name: 'collapse',
  durationMs: () => DEFEAT_MS,
  draw(buf: PixelTarget, t: number, p: DefeatParams) {
    if (t < 0 || t >= DEFEAT_MS) return;
    if (t < DEFEAT_HOLD_MS) {
      for (const b of p.body.pixels) buf.put(b.x, b.y, b.c);
      return;
    }
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const ground = p.body.bottom;
    const pieces = breakUp(p);
    const inside = insideBounds(p.bounds);
    const air = masked(buf, (x, y) => y <= ground && inside(x, y));
    const late = seg(t, DEFEAT_MS - 300, DEFEAT_MS - 90);
    const lastLands = Math.max(...pieces.map((c) => c.lands));

    // dust behind the pieces: every landing pushes a cloud out along the ground to each side
    pieces.forEach((c, i) => {
      const age = t - c.lands;
      if (age < 0) return;
      const u = outCubic(clamp01(age / 330));
      // the last thing to come down hits hardest
      const big = Math.min(1, c.area / 220) * (0.75 + 0.25 * (c.lands / lastLands));
      for (const side of [-1, 1]) {
        const id = 2 * i + (side > 0 ? 1 : 0);
        const r = lerp(2, randRange(5, 9, seed, 81, id) * big, clamp01(age / 130));
        const x = c.x + c.w / 2 + c.drift + side * randRange(6, 28, seed, 82, id) * u + p.dir * 5 * u;
        const y = ground - r * 0.6 - randRange(0, 15, seed, 83, id) * u;
        dustPuff(air, x, y, r, { ground, thin: 0.22 + 0.78 * seg(age, 50, 400), ramp, seed: seed + 13 * id });
      }
    });

    for (const c of pieces) {
      if (t >= c.lands + CRUSH_MS) continue;
      const k = Math.max(0, t - c.loose) / (c.lands - c.loose);
      const fall = Math.min(1, k * k);
      if (t < CRACK_END_MS || k === 0) {
        // still standing: the cracks run bright, then dark, and the whole weight gives a jolt
        const jolt = t < DEFEAT_HOLD_MS + 17 ? 0 : 1;
        for (let j = 0; j < c.h; j++) {
          for (let i = 0; i < c.w; i++) {
            const own = c.px[j * c.w + i];
            if (own) buf.put(c.x + i, Math.min(ground, c.y + j + jolt), c.broken[j * c.w + i] ? at(ramp, jolt ? L.hot : L.white) : own);
          }
        }
        continue;
      }
      // falling, slowly turning; then pressed flat on the ground
      const flat = clamp01((t - c.lands) / CRUSH_MS);
      const a = c.turn * Math.min(1, k) ** 1.4;
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      const [mx, my] = [c.w / 2, c.h / 2];
      const ox = c.x + mx + c.drift * Math.min(1, k);
      const oy = c.y + my + c.drop * fall;
      const R = Math.ceil(Math.hypot(mx, my));
      const drawn = (x: number, y: number): Packed | 0 => {
        const i = Math.floor(cos * x + sin * y + mx);
        const j = Math.floor(-sin * x + cos * y + my);
        if (i < 0 || j < 0 || i >= c.w || j >= c.h) return 0;
        const own = c.px[j * c.w + i];
        if (!own) return 0;
        if (flat > 0) return at(ramp, rand01(seed, i, j, 77) < 0.5 ? L.body : L.dim);
        return c.broken[j * c.w + i] ? at(ramp, L.dark) : own;
      };
      for (let y = -R; y <= R; y++) {
        for (let x = -R; x <= R; x++) {
          const colour = drawn(x + 0.5, y + 0.5);
          if (!colour) continue;
          const row = Math.floor(oy + y);
          air.put(Math.floor(ox + x * (1 + 0.3 * flat)), Math.min(ground, flat > 0 ? Math.round(lerp(row, ground, flat * 0.8)) : row), colour);
        }
      }
    }

    const light = palette(ramp);
    const dull = palette([ramp[0], ...ramp.slice(0, -1)]); // one level darker
    // stones: they jump out of every landing and stay lying in a heap until they crumble
    pieces.forEach((c, i) => {
      const n = Math.min(3, Math.max(1, Math.round(c.area / 110)));
      const age = t - c.lands;
      if (age < 0) return;
      for (let k = 0; k < n; k++) {
        const id = i * 4 + k;
        const way = rand01(seed, 84, id) < 0.5 ? -1 : 1;
        const vx = way * randRange(0.01, 0.09, seed, 85, id) + p.dir * 0.015;
        const vy = randRange(0.07, 0.2, seed, 86, id);
        const airborne = Math.min(age, vy / STONE_G);
        const x = Math.round(c.x + c.w * randRange(0.2, 0.8, seed, 87, id) + c.drift + vx * airborne);
        const rest = ground - (k === 0 ? 3 : 1) - Math.round(randRange(0, 4, seed, 88, id) * (Math.abs(vx) < 0.045 ? 1 : 0));
        const y = Math.min(rest, Math.round(ground - 3 - vy * age + STONE_G * age * age));
        const shape = k === 0 && c.area > 150 ? BLOCKS[i % BLOCKS.length] : STONES[id % STONES.length];
        inked(crumbling(air, late, seed + 40 + id), at(ramp, L.shadow), (b) => glyph(b, x, y, shape, id % 3 ? light : dull));
      }
    });
  },
};
