/**
 * Quench: a defeated body of rock with fire inside loses its shell. The plates of black rock drop off, the outer ones first, and are
 * dust before they reach the ground; what is left standing is the net of glowing seams between them, the whole shape of the body in
 * lines. Without its shell it flares up once and goes out, from the feet and the tail inwards. No flames, no ash, no stones on the
 * ground (burn, collapse).
 *
 *   0 ──hold (the sprite itself)── the seams light up ──plates drop──▶ flare ──the net goes out──▶ bodyMs
 *
 * draw(buf, t, params) is a pure function of its arguments. The plates are the sprite's own pixels, never blended.
 */
import { masked, type PixelTarget } from '../buffer';
import { at, fitRamp, L, unpack, type Packed } from '../color';
import { clamp01, seg } from '../ease';
import { noise2, rand01, randRange } from '../rng';
import type { FxEffect } from '../types';
import { DEFEAT_HOLD_MS, insideBounds, type DefeatParams } from './defeatCommon';

/** The seams light up until here (two frames at 60 fps after the hold). */
const LIT_MS = DEFEAT_HOLD_MS + 33;
/** The last plate comes loose; the net is at its brightest a little later. */
const LOOSE_MS = 135;
const FLARE_MS = 175;
/** How long a plate falls before it has gone to dust. */
const FALL_MS = 125;
const GRAVITY = 0.0042;
const PLATE = 10;
const QUENCH_MS = 300;

/** Glow in the drawing itself: strong orange, red or yellow (hellhound: mane, cracks, eye, mouth, claws). Everything else is rock, the dark red belly too. */
function isGlow(c: Packed): boolean {
  const [r, g, b] = unpack(c);
  return r > 150 && r - b > 90 && r >= g;
}

interface Cell {
  readonly x: number;
  readonly y: number;
  readonly c: Packed;
  readonly plate: number;
  /** on a seam: stays when the rock is gone */
  readonly seam: boolean;
  /** 0 = heart of the body … 1 = farthest away */
  readonly far: number;
}
interface Plan {
  readonly cells: readonly Cell[];
  /** ms at which each plate comes loose, and its way sideways (px) */
  readonly plates: readonly { loose: number; drift: number }[];
}
const plans = new WeakMap<DefeatParams, Plan>();

function plan(p: DefeatParams): Plan {
  const known = plans.get(p);
  if (known) return known;
  const seed = p.seed ?? 1;
  const { pixels, top, bottom } = p.body;
  const xs = pixels.map((b) => b.x);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [W, H] = [right - left + 1, bottom - top + 1];
  const [cols, rows] = [Math.max(2, Math.round(W / PLATE)), Math.max(2, Math.round(H / PLATE))];
  const cores = Array.from({ length: cols * rows }, (_, i) => ({
    // every second row half a plate further on: no straight lines across the body
    x: left + (((i % cols) + (Math.floor(i / cols) % 2 ? 0.5 : 0) + randRange(-0.15, 0.65, seed, 21, i)) * W) / cols,
    y: top + ((Math.floor(i / cols) + randRange(-0.05, 1.05, seed, 22, i)) * H) / rows,
  }));
  const heart = { x: pixels.reduce((n, b) => n + b.x, 0) / pixels.length, y: pixels.reduce((n, b) => n + b.y, 0) / pixels.length };
  const owner = new Int16Array(W * H).fill(-1);
  for (const b of pixels) {
    let best = Infinity;
    cores.forEach((c, i) => {
      const d = (c.x - b.x) ** 2 + (c.y - b.y) ** 2;
      if (d < best) [best, owner[(b.y - top) * W + b.x - left]] = [d, i];
    });
  }
  const own = (x: number, y: number) => (x >= left && x <= right && y >= top && y <= bottom ? owner[(y - top) * W + x - left] : -1);
  const reach = Math.max(...pixels.map((b) => Math.hypot(b.x - heart.x, b.y - heart.y)));
  const cells = pixels.map((b): Cell => {
    const me = own(b.x, b.y);
    // a seam is one pixel wide: only the plate on the left or above gives it up
    const broken = [own(b.x + 1, b.y), own(b.x, b.y + 1)].some((o) => o >= 0 && o !== me);
    return { x: b.x, y: b.y, c: b.c, plate: me, seam: broken || isGlow(b.c), far: Math.hypot(b.x - heart.x, b.y - heart.y) / reach };
  });
  const plates = cores.map((c, i) => {
    const far = clamp01(Math.hypot(c.x - heart.x, c.y - heart.y) / reach);
    return { loose: LIT_MS + (LOOSE_MS - LIT_MS) * clamp01(0.75 * (1 - far) + 0.35 * rand01(seed, 23, i)), drift: ((c.x - heart.x) / W) * 16 + randRange(-3, 3, seed, 24, i) };
  });
  const made = { cells, plates };
  plans.set(p, made);
  return made;
}

export const quench: FxEffect<DefeatParams> = {
  name: 'quench',
  durationMs: () => QUENCH_MS,
  draw(buf: PixelTarget, t: number, p: DefeatParams) {
    if (t < 0 || t >= QUENCH_MS) return;
    if (t < DEFEAT_HOLD_MS) {
      for (const b of p.body.pixels) buf.put(b.x, b.y, b.c);
      return;
    }
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const ground = p.body.bottom;
    const { cells, plates } = plan(p);
    const inside = insideBounds(p.bounds);
    const air = masked(buf, (x, y) => y <= ground && inside(x, y));

    // the net: warm while the shell comes off, then the flare, then out from the far ends inwards
    const flare = seg(t, LIT_MS + 30, FLARE_MS);
    const out = seg(t, FLARE_MS + 15, 298);
    for (const c of cells) {
      if (!c.seam) continue;
      const heat = 0.62 + 0.55 * flare - 0.25 * c.far - out * (1.25 + 0.4 * c.far) + 0.12 * (noise2(c.x * 0.2, c.y * 0.2, seed + 5) - 0.5);
      if (heat <= 0.02) continue;
      air.put(c.x, c.y, at(ramp, heat > 0.88 ? L.white : heat > 0.66 ? L.hot : heat > 0.42 ? L.bright : heat > 0.22 ? L.body : heat > 0.1 ? L.dim : L.dark));
    }

    for (const c of cells) {
      const q = plates[c.plate];
      const age = t - q.loose;
      if (age <= 0) {
        // still in place, over the net
        if (!c.seam) buf.put(c.x, c.y, c.c);
        continue;
      }
      if (age >= FALL_MS || c.seam) continue;
      const u = age / FALL_MS;
      if (noise2(c.x * 0.5, c.y * 0.5, seed + 9) < (u - 0.25) * 1.25) continue;
      air.put(Math.round(c.x + q.drift * u), Math.round(c.y + 0.5 * GRAVITY * age * age), c.c);
    }
  },
};
