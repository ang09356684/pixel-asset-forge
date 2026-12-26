/**
 * hacker: a program. Light goes up from his laptop and a small window opens in it, first a line, then its height; blocks are typed into it one
 * after another. At `hit` they run out of the window one behind the other, along a grid, always straight on or straight down, and at the target
 * they pile up into a patch that goes out again block by block. Nothing here is round and nothing is slanted.
 */
import { masked, type PixelTarget } from '../../buffer';
import { at, L, type Ramp } from '../../color';
import { clamp01, outCubic, outQuad, seg } from '../../ease';
import { rand01 } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { flat, inked } from '../enemy/brush';
import { HERO_FRACTION } from '../magicCircle';

/** the window: its size, and its middle and lower edge from the emitter (x forwards, y down) */
const [WIDE, HIGH, MIDDLE, FOOT] = [25, 20, -2, -4];
const TITLE = 4;
/** which of the 4 x 3 places in it have a block, in the order in which they are typed */
const TYPED = [0, 2, 3, 4, 5, 7, 9, 10, 11] as const;
/** cells from one block to the next on the way, and the size of a block */
const STEP = 6;
const SIZE = 5;
/** blocks in the row that flies (the last three are only every other one) */
const ROW = 9;
/** the patch on the target, in the order in which the blocks arrive; the first five are there at once. No further out than 3 columns:
 *  FREE_BEHIND (geometry.ts) */
const PATCH = [
  [0, 0], [1, 0], [0, 1], [-1, -1], [2, -1], [-1, 1], [0, -2], [3, 0], [1, 2], [-2, 0], [2, 2], [-1, 3],
  [1, -3], [-3, -2], [3, 1], [-2, 2], [0, 3], [-2, -2], [2, -3], [3, -2], [-3, 1], [3, 3], [-1, -4], [1, 4],
] as const;
const PATCH_MS = 400;

function rect(target: PixelTarget, x: number, y: number, w: number, h: number, c: number): void {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) target.put(x + i, y + j, c);
}
/** One lit block: brighter along its top and left edge, darker along the other two. */
function block(target: PixelTarget, ramp: Ramp, x: number, y: number, size: number, level: number): void {
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) target.put(x + i, y + j, at(ramp, i === 0 || j === 0 ? Math.min(L.white, level + 1) : i === size - 1 || j === size - 1 ? level - 1 : level));
  }
}

/** The light between laptop and window: two edges, and every fourth cell of what is between them. */
function beam(target: PixelTarget, s: CastSite, up: number): void {
  const rows = -FOOT * up;
  for (let k = 0; k < rows; k++) {
    const half = 1 + (k / -FOOT) * (WIDE / 2 - 2);
    const x0 = s.x + Math.round((k / -FOOT) * MIDDLE) * s.dir;
    for (let x = Math.ceil(-half); x <= half; x++) {
      const edge = Math.abs(x) > half - 1;
      if (edge || ((x + k) & 3) === 0) target.put(x0 + x, s.y - k, at(s.ramp, edge ? L.body : L.dim));
    }
  }
}

/** `u` 0..1 opens the window and fills it; `lit` 0..1 lights its blocks up in the order in which they will leave. */
function screen(target: PixelTarget, s: CastSite, u: number, lit: number): void {
  beam(target, s, clamp01(0.2 + u * 8));
  const w = 1 + 2 * Math.round(((WIDE - 1) / 2) * outCubic(seg(u, 0.08, 0.26)));
  const h = Math.max(1, Math.round(HIGH * outQuad(seg(u, 0.24, 0.72))));
  if (u < 0.08) return;
  // it opens downwards from its title bar
  const [mid, x0, y0] = [s.x + MIDDLE * s.dir, s.x + MIDDLE * s.dir - (WIDE - 1) / 2, s.y + FOOT - HIGH + 1];
  const inner = h - TITLE - 1;
  inked(target, at(s.ramp, L.shadow), (b) => {
    rect(b, mid - (w - 1) / 2, y0, w, h, at(s.ramp, L.bright));
    if (inner > 0) rect(b, x0 + 1, y0 + TITLE, WIDE - 2, inner, at(s.ramp, L.shadow));
    if (h >= TITLE) for (const i of [0, 1, 2]) rect(b, x0 + 2 + i * 3, y0 + 1, 2, 2, at(s.ramp, L.shadow));
  });
  TYPED.forEach((place, k) => {
    const [col, row] = [place % 4, Math.floor(place / 4)];
    if (u < 0.45 + (0.55 * (k + 1)) / TYPED.length || TITLE + 1 + row * 5 + 4 >= h) return; // its place is not open yet
    block(target, s.ramp, x0 + 3 + col * 5, y0 + TITLE + 1 + row * 5, 4, k / TYPED.length < lit ? L.hot : L.body);
  });
}

/** The places on the way from a to b: along the grid, one down whenever it falls behind the straight line. */
function way(a: Point, b: Point): Point[] {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const nx = Math.max(1, Math.round(Math.abs(dx) / STEP));
  const ny = Math.round(Math.abs(dy) / STEP);
  const pts: Point[] = [{ x: a.x, y: a.y }];
  for (let i = 1, j = 0; i <= nx; i++) {
    const x = a.x + Math.sign(dx) * i * STEP;
    pts.push({ x, y: a.y + Math.sign(dy) * j * STEP });
    while (j < Math.round((i / nx) * ny)) pts.push({ x, y: a.y + Math.sign(dy) * ++j * STEP });
  }
  pts[pts.length - 1] = { x: Math.round(b.x), y: Math.round(b.y) };
  return pts;
}

function row(target: PixelTarget, s: CastSite, pts: readonly Point[], head: number): void {
  inked(target, at(s.ramp, L.shadow), (b) => {
    for (let k = ROW - 1; k >= 0; k--) {
      const p = pts[head - k];
      if (!p || (k > 5 && k % 2)) continue;
      block(b, s.ramp, p.x - 2, p.y - 2, k === 0 ? SIZE + 1 : k > 5 ? 3 : SIZE, k === 0 ? L.white : k < 3 ? L.hot : k < 6 ? L.bright : L.body);
    }
  });
}

export const codeWindow: CastLook = {
  name: 'code-window',
  impactMs: PATCH_MS,
  arc: 0,

  unfold(target, s, t, _motionMs, charge) {
    screen(target, s, writing(s.windowMs, t, 0, FIGURE_DONE), charge ? charging(s.windowMs, t) : 0);
  },

  release(target, s, u) {
    if (u < HERO_FRACTION) return screen(flat(target, at(s.ramp, L.white)), s, 1, 1);
    // the window goes out in squares, and the first block is on its way
    const gone = seg(u, 0.3, 0.95);
    screen(masked(target, (x, y) => rand01(Math.floor(x / 5) * 7 + Math.floor(y / 5) * 131, 3) > gone), s, 1, 1);
    inked(target, at(s.ramp, L.shadow), (b) => block(b, s.ramp, s.x - 2, s.y - 2, SIZE + 1, L.white));
  },

  flight(target, s, f, tFlight) {
    const pts = way(s, f.to(tFlight));
    row(target, s, pts, Math.min(pts.length - 1, Math.floor((tFlight / f.durationMs) * pts.length)));
  },

  missile(target, s, p) {
    row(target, s, [-3, -2, -1, 0].map((i) => ({ x: p.x + i * STEP * s.dir, y: p.y + (i < -1 ? -STEP : 0) })), 3);
  },

  impact(target, s, p, _velocity, t) {
    inked(target, at(s.ramp, L.shadow), (b) => {
      PATCH.forEach(([x, y], k) => {
        const age = t - Math.max(0, k - 4) * 9;
        const gone = 210 + rand01(k, s.seed) * (PATCH_MS - 230);
        if (age < 0 || t > gone) return;
        const level = age < 30 ? L.white : gone - t < 40 ? L.hot : k % 5 === 3 ? L.body : k % 3 === 1 ? L.hot : L.bright;
        block(b, s.ramp, p.x - 2 + x * STEP, p.y - 2 + y * STEP, k === 0 ? SIZE + 1 : SIZE, level);
      });
    });
  },
};
