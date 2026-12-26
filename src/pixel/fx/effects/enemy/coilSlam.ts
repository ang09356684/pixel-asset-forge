/**
 * naga, a warrior queen on a snake's body, who strikes with golden talons like a snake that bites. Black scales, violet belly plates and
 * points of gold; nothing glows (abyssal_dragon has the violet fire, undead_knight and death_knight the violet blades).
 *
 * - slither, the way of the talons: a length of snake winds along the arm and shoots forward, plate after plate, a gold point in front.
 * - coilSlam, the hit: a small star at the talons, and her tail comes out from behind her own coil, low, across the target's waist, so that
 *   the talons above it stay in sight; the thin tip closes once round the far side, flicks open and all of it falls apart into loose
 *   scales. A blow, not a bond: only in front of the body, there for a blink, never higher than the ribs. (A closed ring round the waist
 *   was tried: it looked like a grin, a belt and a basket.)
 *
 * WAY, EDGE and the lines of the tail are measured on the attack drawings (the strike: reach 54, its front-most cell is the tip). EDGE is
 * the front outline of her coil: the tail comes out from behind it, so if the drawings change, that is what to measure again.
 */
import { masked, type PixelTarget } from '../../buffer';
import { at, fitRamp, L, RAMPS, type Packed, type Ramp } from '../../color';
import { clamp01, lerp, outCubic, seg, smoothstep } from '../../ease';
import { rand01, randRange } from '../../rng';
import type { FxEffect, Point } from '../../types';
import { SLASH_CONTACT_MS, SLASH_SWEEP_MS } from '../slash';
import { glyph, inked, palette } from './brush';
import type { CutParams } from './meleeCuts';
import type { BlowParams } from './meleeHits';

const BACK = RAMPS.scales;

/** What a piece of snake looks like: `along` px from its tail end, `v` -1 (top of the back) … 1 (belly side), j the same in px. */
type Skin = (along: number, j: number, v: number, h: number) => Packed | 0;

/** A length of snake along a path: s runs 0 … 1, half = half its thickness there. `up` is the way it goes (1 right, -1 left): the back stays on top. */
function snake(target: PixelTarget, path: (s: number) => Point, long: number, half: (s: number) => number, up: number, skin: Skin): void {
  const n = Math.ceil(long * 2.5);
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const [a, b] = [path(Math.max(0, s - 0.01)), path(Math.min(1, s + 0.01))];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [(-(b.y - a.y) / len) * up, ((b.x - a.x) / len) * up];
    const q = path(s);
    const h = half(s);
    for (let j = -h; j <= h; j += 0.4) {
      const c = skin(s * long, j, h > 0 ? j / h : 0, h);
      if (c) target.put(Math.floor(q.x + nx * j), Math.floor(q.y + ny * j), c);
    }
  }
}

const PLATE = 4.5;
/** Black back with light on the top edge and a row of diamonds, gold points on the hem, violet belly plates. */
function scaled(belly: Ramp): Skin {
  return (along, j, v, h) => {
    if (h < 1.6) return at(BACK, v < 0 ? L.body : L.dim);
    if (v > 0.38) return at(belly, along % PLATE < 1.1 ? L.dim : v > 0.8 ? L.body : L.bright);
    if (v > 0.38 - 1.1 / h) return along % PLATE < 2 ? at(belly, L.hot) : at(BACK, L.shadow);
    if (v < -0.8) return at(BACK, L.bright);
    const spot = Math.abs(j + 0.3 * h) + Math.abs((along % (2 * PLATE)) - PLATE);
    return at(BACK, h > 4 && spot < 2.4 ? (spot < 1 ? L.bright : L.body) : L.dark);
  };
}
/** The same snake in the first white frames: only the lines between the plates and the hem are left. */
const flash = (belly: Ramp): Skin => (along, _j, v, h) => at(belly, (v > 0.38 && along % PLATE < 1.1) || Math.abs(v - 0.3) < 0.5 / h ? L.hot : L.white);

/** The way of the talons (sprite px): down her stretched arm, from the shoulder to the points. */
const WAY = { x: 0.963, y: 0.27, long: 36, wind: 5.5 } as const;
/** Gone before the white of the hit is: after that the talons themselves are in sight. */
const GONE_MS = SLASH_CONTACT_MS + 25;

export const slither: FxEffect<CutParams> = {
  name: 'slither',
  durationMs: () => GONE_MS,
  draw(target: PixelTarget, t: number, p: CutParams) {
    if (t < 0 || t >= GONE_MS) return;
    const ramp = fitRamp(p.ramp);
    const f = p.hit.x < p.centre.x ? -1 : 1;
    // px behind the hit: where the point is, where the tail is
    const head = WAY.long * (1 - outCubic(seg(t, 0, SLASH_SWEEP_MS)));
    const tail = lerp(WAY.long, 0, smoothstep(seg(t, SLASH_CONTACT_MS - 5, GONE_MS)));
    if (tail - head < 3) return;
    const path = (s: number): Point => {
      const back = lerp(tail, head, s);
      const side = Math.sin(back / 4.2) * WAY.wind * clamp01(back / 9);
      return { x: p.hit.x + 0.5 - f * (WAY.x * back) + WAY.y * side * f, y: p.hit.y + 0.5 - WAY.y * back + WAY.x * side };
    };
    const long = tail - head;
    inked(target, at(BACK, L.shadow), (b) => {
      snake(b, path, long * 1.4, (s) => Math.min(3, 0.6 + 3.6 * s ** 0.7) * (s > 0.9 ? 1 - (s - 0.9) * 4 : 1), f, scaled(ramp));
      // the talons in front
      for (let i = 0; i <= 14; i++) {
        const q = path(1 - (0.16 * i) / 14);
        const h = (i / 14) * 2.2;
        for (let j = -h; j <= h; j += 0.5) b.put(Math.floor(q.x), Math.floor(q.y + j), at(ramp, j < 0 ? L.white : L.hot));
      }
    });
  },
};

const HERO_MS = 30;
/** The tail: half its thickness; its middle lies this far behind the point of the hit and this far below it (px), so that the talons stay in sight. */
const COIL = { thick: 5.6, deep: 5, low: 16 } as const;
/** Its line in px, x forward from the middle: from her own coil, low, across the target, up round the far side, to the tip of the tail.
 *  It lands wide, the tip closes round the target, then it flicks open. */
type Line = readonly (readonly [number, number])[];
const LAND: Line = [[-42, 22], [-24, 16], [-4, 8], [11, 0], [17, -8], [20, -13], [23, -9]];
const TIGHT: Line = [[-42, 22], [-23, 17], [-5, 9], [9, 2], [16, -6], [13, -12], [7, -10]];
const FLICK: Line = [[-42, 22], [-24, 17], [-6, 10], [9, 3], [17, -4], [21, -12], [22, -20]];
const LONG = 78;
/** The front edge of her coil in the drawings after the hit: px below the point of the hit, px behind it. The tail comes out from behind it. */
const EDGE: Line = [[24, 34], [30, 32], [34, 30], [37, 28], [99, 28]];
const TIGHT_MS = 80;
const LET_GO_MS = 115;
const OPEN_MS = 180;
const COIL_MS = 340;
const PIECES = 14;
const STAR = ['...6...', '...6...', '..666..', '6666666', '..666..', '...6...', '...6...'];
const LOOSE: readonly (readonly string[])[] = [['.4.', '433', '.2.'], ['43', '32'], ['.44', '432', '32.']];

export const coilSlam: FxEffect<BlowParams> = {
  name: 'coil-slam',
  durationMs: () => COIL_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= COIL_MS) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const f = p.forward;
    const [cx, cy] = [p.at.x + 0.5 + f * COIL.deep, p.at.y + COIL.low];
    const [close, open] = [smoothstep(seg(t, HERO_MS, TIGHT_MS)), outCubic(seg(t, LET_GO_MS, OPEN_MS))];
    const line = LAND.map((q, i) => ([0, 1] as const).map((k) => lerp(lerp(q[k], TIGHT[i][k], close), FLICK[i][k], open)));
    const thick = COIL.thick * (1 + 0.12 * close - 0.35 * open);
    const front = (s: number): Point => {
      const q = clamp01(s) * (line.length - 1);
      const i = Math.min(line.length - 2, Math.floor(q));
      const [a, b, c, d] = [line[Math.max(0, i - 1)], line[i], line[i + 1], line[Math.min(line.length - 1, i + 2)]];
      const u = q - i;
      const mix = (k: 0 | 1) => b[k] + 0.5 * u * (c[k] - a[k] + u * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + u * (3 * (b[k] - c[k]) + d[k] - a[k]))); // Catmull-Rom
      return { x: cx + f * mix(0), y: cy + mix(1) };
    };
    /** Thick where it comes from her, the tip of the tail thin. */
    const taper = (s: number) => thick * Math.sqrt(1 - clamp01(1 - s * 12) ** 2) * (s < 0.4 ? 1 : lerp(1, 0.14, ((s - 0.4) / 0.6) ** 0.9));
    /** In front of her coil. */
    const clear = (x: number, y: number) => {
      const down = y - p.at.y;
      const i = Math.max(1, EDGE.findIndex(([q]) => down < q));
      return -f * (x - p.at.x) < lerp(EDGE[i - 1][1], EDGE[i][1], clamp01((down - EDGE[i - 1][0]) / (EDGE[i][0] - EDGE[i - 1][0])));
    };
    // piece by piece it comes loose, and each piece leaves two scales
    const loose = (k: number) => LET_GO_MS + 12 + 50 * rand01(seed, 11, k);

    if (t < OPEN_MS) {
      const skin = t < HERO_MS ? flash(ramp) : scaled(ramp);
      const held: Skin = (along, j, v, h) => (t < loose(Math.min(PIECES - 1, Math.floor((along / LONG) * PIECES))) ? skin(along, j, v, h) : 0);
      inked(masked(target, clear), t < HERO_MS ? at(ramp, L.hot) : at(BACK, L.shadow), (b) => {
        snake(b, front, LONG, taper, f, held);
      });
      // and a small star where the points of the talons go in
      if (t < HERO_MS) inked(target, at(ramp, L.hot), (b) => glyph(b, p.at.x, p.at.y, STAR, palette(ramp)));
    }

    for (let i = 0; i < PIECES * 2; i++) {
      const k = i >> 1;
      const age = t - loose(k);
      if (age < 0 || age >= randRange(80, 160, seed, 12, i)) continue;
      const from = front((k + 0.5) / PIECES);
      if (!clear(from.x, from.y)) continue;
      const x = from.x + (from.x - cx) * age * 0.002 + randRange(-2, 2, seed, 13, i);
      const y = Math.min(from.y + (i % 2 ? 3 : -3) - 0.07 * age + 0.0011 * age * age, (p.groundY ?? Infinity) - 1);
      const kind = i % 6 === 0 ? { '2': at(ramp, L.dim), '3': at(ramp, L.hot), '4': at(ramp, L.white) } : i % 2 ? palette(ramp) : palette(BACK);
      inked(target, at(BACK, L.shadow), (b) => glyph(b, Math.round(x), Math.round(y), LOOSE[i % LOOSE.length], kind));
    }
  },
};
