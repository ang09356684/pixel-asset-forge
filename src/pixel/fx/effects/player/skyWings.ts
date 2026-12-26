/**
 * valkyrie: she leaps, and where the long axe goes into the floor a slender bolt of lightning comes down on it; the floor cracks and lights up, and
 * when the bolt is gone a pair of wings opens from the blade. Bright and sharp, not a heavy blow.
 *
 *   0 ──bolt── 66 ms        40 ──wings open── 110 ──they stand── 200 ──feather by feather they go up and out── 340   (hairs of light on the floor: 500)
 *
 * Everything comes out of one point, p.at = `melee.tip` of the sprites: the place where the blade is in the floor on the hit drawing. Nothing here knows how
 * long her axe is or how low she kneels. The bolt starts at the upper edge of the stage (`body().top`), never above it.
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L, type Ramp } from '../../color';
import { clamp01, inQuad, lerp, outCubic, seg } from '../../ease';
import { arcBand, disc } from '../../raster';
import { rand01, randRange } from '../../rng';
import type { FxEffect } from '../../types';
import type { CutParams } from '../enemy/meleeCuts';
import type { BlowParams } from '../enemy/meleeHits';
import { crumbling, inked } from '../enemy/brush';
import { SLASH_CONTACT_MS } from '../slash';

type P = readonly [number, number];

/** A flat pen along the points, wider than high (`flat` = its height for one of width), so that steep strokes are broad and level ones fine. width(u) along the whole of it; `hot`: 1 white core … 0 only the colour. */
function pen(target: PixelTarget, pts: readonly P[], width: (u: number) => number, ramp: Ramp, hot = 1, flat = 0.4): void {
  const lens = pts.slice(1).map(([x, y], i) => Math.hypot(x - pts[i][0], y - pts[i][1]));
  const total = lens.reduce((a, b) => a + b, 0) || 1;
  const pass = (less: number, colour: number, least: number) => {
    let done = 0;
    lens.forEach((len, i) => {
      for (let d = 0; d <= len; d += 0.4) {
        const w = width((done + d) / total) - less;
        if (w < least) continue;
        const [x, y] = [lerp(pts[i][0], pts[i + 1][0], d / (len || 1)), lerp(pts[i][1], pts[i + 1][1], d / (len || 1))];
        const [W, H] = [Math.max(1, Math.round(w)), Math.max(1, Math.round(w * flat))];
        const [x0, y0] = [Math.round(x - W / 2), Math.round(y - H / 2)];
        for (let yy = y0; yy < y0 + H; yy++) for (let xx = x0; xx < x0 + W; xx++) target.put(xx, yy, colour);
      }
      done += len;
    });
  };
  pass(0, at(ramp, hot > 0.4 ? L.bright : L.body), 0);
  if (hot > 0.4) pass(0, at(ramp, L.hot), 1.6);
  if (hot > 0.4) pass(1.6, at(ramp, L.white), 0.9);
}

interface Place {
  /** where the blade is in the floor, and the last row of the floor */
  x: number;
  y: number;
  ground: number;
  /** the stage: its upper edge, and the side behind the enemy */
  top: number;
  edge: number;
  /** size of the drawing: a tall enemy, and she beside him drawn smaller, get a larger one */
  k: number;
}
function placeOf(p: BlowParams): Place {
  const body = p.body?.();
  const ground = p.groundY ?? p.at.y;
  return {
    x: p.at.x, y: Math.min(p.at.y, ground), ground,
    top: Math.max(0, body?.top ?? ground - 90), edge: body?.edge ?? Infinity,
    k: Math.max(1, Math.min(1.35, (body?.tall ?? 70) / 76)),
  };
}
/** cells for one cell of a drawing that reaches `far` cells to that side: `k`, less when the edge of the stage is nearer */
const roomy = (g: Place, side: number, far: number): number => (side > 0 ? Math.min(g.k, Math.max(0.3, (g.edge - 4 - g.x) / far)) : g.k);

/**
 * The bolt, x cells beside where it strikes, y 0 = top of the stage … 1 = the blade: a few long clean strokes. It comes in over the back of the enemy
 * and turns to the blade below his chin: enemies look to the left, so neither his face nor hers is behind it.
 */
const REACH = 36;
const BOLT: readonly P[] = [[REACH, 0], [22, 0.31], [30, 0.36], [10, 0.73], [17, 0.77], [0, 1]];
const FORKS: readonly (readonly P[])[] = [[[17, 0.77], [27, 0.86], [25, 0.875], [33, 0.98]], [[30, 0.36], [36, 0.49], [34, 0.505], [39, 0.66]]];
/** one who stands close to the edge: the upper half keeps to the edge, behind his back, and is thinner (its strokes this much shorter) */
const FOLD = 0.45;

function bolt(target: PixelTarget, g: Place, ramp: Ramp, f: 1 | -1, width: number): void {
  const wide = roomy(g, f, REACH + 4);
  const tight = wide < g.k * 0.95;
  const place = ([x, v]: P): P => [
    g.x + f * (tight && v < 0.6 ? REACH * wide - (REACH - x) * FOLD * g.k : x * wide),
    g.top + 2 + v * (g.y - g.top - 2),
  ];
  const needle = (u: number) => width * g.k * (0.42 + 0.58 * Math.sin(Math.PI * u) ** 0.7) * (tight ? lerp(0.42, 1, seg(u, 0.35, 0.65)) : 1);
  inked(target, at(ramp, L.dim), (b) => {
    const inside: PixelTarget = { put: (x, y, c) => (y > g.top + 1 && y <= g.ground ? b.put(x, y, c) : undefined) };
    for (const fork of tight ? FORKS.slice(0, 1) : FORKS) pen(inside, fork.map(place), (u) => Math.max(0.6, 2.6 * g.k * (1 - u) ** 0.8), ramp);
    pen(inside, BOLT.map(place), needle, ramp);
  });
}

/** Hair-thin cracks that light up in the floor, long to both sides, the short ones run back into the picture (up). They go out from the ends. */
const CRACK = 42;
const CRACKS: readonly (readonly P[])[] = [
  [[0, 0], [7, -2], [12, -1], [21, -4], [27, -3], [39, -6]],
  [[0, 0], [-8, -1], [-13, -4], [-22, -3], [-28, -6], [-41, -5]],
  [[12, -1], [19, 1], [29, 0]],
  [[-8, -1], [-16, 1], [-26, 0]],
  [[7, -2], [12, -7], [19, -9]],
  [[-13, -4], [-18, -8], [-26, -10]],
];
function cracks(target: PixelTarget, g: Place, ramp: Ramp, f: 1 | -1, t: number, out: number): void {
  const reach = outCubic(seg(t, 0, 90)) * CRACK;
  const cool = CRACK * (1 - out);
  const ahead = roomy(g, f, CRACK);
  const px = new Map<string, readonly [number, number, number]>();
  for (const way of CRACKS)
    for (let i = 1; i < way.length; i++)
      for (let d = 0; d <= 1; d += 0.05) {
        const off = lerp(way[i - 1][0], way[i][0], d);
        const far = Math.abs(off);
        if (far > reach || far >= cool) continue;
        const [x, y] = [Math.round(g.x + f * off * (off > 0 ? ahead : g.k)), Math.round(g.ground + lerp(way[i - 1][1], way[i][1], d))];
        const level = t < 60 || far > reach - 8 ? L.white : far < cool * 0.5 && t < 300 ? L.hot : L.bright;
        px.set(`${x},${y}`, [x, y, level]);
        if (far < 12 && t < 260) px.set(`${x},${y + 1}`, [x, y + 1, level]);
      }
  for (const [x, y] of px.values()) for (const dy of [-1, 1]) if (!px.has(`${x},${y + dy}`)) target.put(x, y + dy, at(ramp, L.shadow));
  for (const [x, y, level] of px.values()) target.put(x, y, at(ramp, level));
}

/** the flash where the blade bites: a few long thin rays, low and wide: [turn above the floor, cells] */
const RAYS: readonly P[] = [[0.03, 30], [0.17, 19], [0.36, 13], [0.62, 12], [0.8, 18], [0.97, 27]];
function flash(target: PixelTarget, g: Place, ramp: Ramp, t: number): void {
  if (t >= 75) return;
  const u = seg(t, 0, 75);
  for (const [turn, long] of RAYS) {
    const a = Math.PI * turn;
    const end = long * (Math.cos(a) > 0 ? roomy(g, 1, long * 1.1) : g.k) * (0.7 + 0.4 * outCubic(u));
    for (let d = end * inQuad(u); d < end; d += 0.5) disc(target, g.x + Math.cos(a) * d + 0.5, g.y - 1 - Math.sin(a) * d * 0.7 + 0.5, Math.max(0.5, 1.9 * (1 - d / end)), at(ramp, d < end * 0.65 ? L.white : L.hot));
  }
}

/**
 * The right wing, cells from the blade, y upwards: the wing she wears at her temple (art/inbox/valkyrie-new-C.png), large. Broad feathers in two rows that
 * overlap, the uppermost longest and steepest, each one below it shorter and flatter; the short row lies on their roots; the root itself is one solid
 * piece with a band of gold along its upper edge.
 */
interface Feather {
  root: P;
  long: number;
  /** degrees above the floor */
  up: number;
  wide: number;
}
/** uppermost first */
const LONG: readonly Feather[] = [
  { root: [9, 19], long: 47, up: 60, wide: 10 }, { root: [10, 16], long: 46, up: 46, wide: 10 }, { root: [10, 13], long: 41, up: 33, wide: 9.5 },
  { root: [9, 10], long: 34, up: 21, wide: 9 }, { root: [7, 7], long: 26, up: 10, wide: 8 }, { root: [4, 4], long: 18, up: 1, wide: 6.5 },
];
const SHORT: readonly Feather[] = [
  { root: [7, 18], long: 23, up: 56, wide: 8 }, { root: [7, 14], long: 22, up: 40, wide: 8 }, { root: [6, 10], long: 19, up: 25, wide: 7.5 }, { root: [4, 6], long: 15, up: 12, wide: 6.5 },
];
const ROOT: readonly P[] = [[0, 0], [3, 7], [6, 14], [10, 22]];
const BAND: readonly P[] = [[-1, 0], [0, 8], [3, 17], [9, 26], [15, 35]];
const WING = 46;
const RAD = Math.PI / 180;

/** a round pen along the points: `ink` around it, then the colours one inside the other, each this much narrower than the one before */
function leaf(target: PixelTarget, pts: readonly P[], width: (u: number) => number, ink: number, fills: readonly (readonly [number, number])[]): void {
  inked(target, ink, (b) => {
    for (const [less, colour] of fills)
      for (let i = 1; i < pts.length; i++) {
        const len = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) || 1;
        for (let d = 0; d <= len; d += 0.5) {
          const w = width((i - 1 + d / len) / (pts.length - 1)) - less;
          if (w > 0.8 || (less === 0 && w > 0)) disc(b, lerp(pts[i - 1][0], pts[i][0], d / len) + 0.5, lerp(pts[i - 1][1], pts[i][1], d / len) + 0.5 - less * 0.2, Math.max(0.5, w / 2), colour);
        }
      }
  });
}

/** wide/high: cells for one cell of the drawing. up 0..1: the feathers come down from the upper edge one after the other; off 0..1: they let go, the lowest first */
function wing(all: PixelTarget, g: Place, ramp: Ramp, side: number, wide: number, high: number, up: number, off: number): void {
  const target: PixelTarget = { put: (x, y, c) => (y <= g.ground ? all.put(x, y, c) : undefined) };
  const thick = Math.min(1.15, (wide + high) / 2);
  // whole 64ths: the same wing wherever it stands
  const place = ([x, y]: P): P => [g.x + Math.round(side * x * wide * 64) / 64, g.y - Math.round(y * high * 64) / 64];
  const rise = outCubic(clamp01(up * 1.5));
  const white = off < 0.7 ? [[0, at(ramp, L.hot)], [2.2, at(ramp, L.white)]] as const : [[0, at(ramp, L.bright)]] as const;
  const row = (feathers: readonly Feather[], ink: number, late: number, early: number) => {
    const n = feathers.length;
    // the lowest first, so that each lies on the one below it
    for (let i = n - 1; i >= 0; i--) {
      const { root, long, up: deg, wide: w } = feathers[i];
      const spread = outCubic(seg(up, 0.12 + late + 0.05 * i, 0.6 + late + 0.05 * i));
      const gone = seg(off, 0.06 * (n - 1 - i) - early, 0.62 + 0.06 * (n - 1 - i) - early);
      if (spread <= 0 || gone >= 0.92) continue;
      const a = lerp(70, deg, spread) * RAD;
      const len = long * (0.4 + 0.6 * spread);
      const drift = 9 * inQuad(gone);
      const pts = [0, 0.25, 0.5, 0.75, 1].map((u): P => {
        const v = lerp(gone * 0.75, 1, u); // it goes out from the root: what is left flies on
        const bend = 4 * v * v - 2 * v; // it hangs a little and its end turns up
        return place([root[0] * rise + Math.cos(a) * (v * len + drift) - Math.sin(a) * bend, root[1] * rise + Math.sin(a) * (v * len + drift) + Math.cos(a) * bend]);
      });
      leaf(target, pts, (u) => w * thick * (1 - gone * 0.75) * (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, u * 1.1))) * (1 - clamp01((u - 0.5) / 0.5) ** 1.8), ink, white);
    }
  };
  row(LONG, at(ramp, L.dim), 0, 0);
  row(SHORT, at(ramp, L.body), 0.14, 0.2);
  const left = seg(off, 0, 0.4);
  if (left >= 1) return;
  // they go out from the blade upwards, along their own line
  const part = (way: readonly P[]) => way.map((_, j) => {
    const v = lerp(left, 1, j / (way.length - 1)) * (way.length - 1);
    const i = Math.min(way.length - 2, Math.floor(v));
    return place([lerp(way[i][0], way[i + 1][0], v - i) * rise, lerp(way[i][1], way[i + 1][1], v - i) * rise]);
  });
  leaf(target, part(ROOT), (u) => thick * (1 - left) * (6 + 3 * u), at(ramp, L.bright), [[0, at(ramp, L.white)]]);
  leaf(target, part(BAND), (u) => thick * (1 - left) * 4.6 * (1 - 0.75 * u ** 1.5), at(ramp, L.dim), [[0, at(ramp, L.bright)], [2, at(ramp, L.hot)]]);
}

/** what is left where the axe was, while she pulls it out: a few hairs of light that climb out of the floor */
function leftover(target: PixelTarget, g: Place, ramp: Ramp, t: number): void {
  const step = Math.floor(t / 45);
  for (let i = 0; i < (t < 330 ? 3 : 2); i++) {
    if (rand01(step, i, 5) < 0.25) continue;
    const [x, y] = [g.x + randRange(-14, 14, step, i, 1), g.ground - randRange(0, 2, step, i, 2)];
    const lean = randRange(5, 10, step, i, 3) * (rand01(step, i, 4) < 0.5 ? -1 : 1);
    const up = randRange(8, 15, step, i, 6);
    // up, a short step back, up again: never two level strokes above each other
    pen(target, [[x, y], [x + lean * 0.7, y - up * 0.5], [x + lean * 0.35, y - up * 0.6], [x + lean, y - up]], () => 1, ramp, t < 380 ? 1 : 0.2);
  }
}

const BOLT_MS = 66;
const WINGS_FROM_MS = 40;
const OPEN_MS = 110;
/** the wings let go … */
const LEAVE_MS = 200;
const LEAVING_MS = 140;
/** … or this long after the fall of the enemy, if that is sooner, and all the rest with them: gone well before the next one is there (GONE_AT_MS, killingBlow.ts) */
const FALLEN_MS = 115;
const END_MS = 500;
/** the wing on her side stays below her chin: narrower and lower, however tall the enemy is */
const HERS: P = [0.8, 0.62];

export const skyWings: FxEffect<BlowParams> = {
  name: 'sky-wings',
  durationMs: () => END_MS,
  draw(all, t, p) {
    if (t < 0 || t >= END_MS) return;
    const ramp = fitRamp(p.ramp);
    const g = placeOf(p);
    const f = p.forward;
    const fallen = (p.fell?.() ?? Infinity) + FALLEN_MS;
    const gone = seg(t, fallen, fallen + LEAVING_MS);
    if (gone >= 1) return;
    const off = Math.max(gone, seg(t, LEAVE_MS, LEAVE_MS + LEAVING_MS));
    // nothing below the row under the ground: the next one is the last of the stage
    const target: PixelTarget = { put: (x, y, c) => (x + 1 < g.edge && y <= g.ground + 1 ? all.put(x, y, c) : undefined) };
    cracks(target, g, ramp, f, t, Math.max(gone, seg(t, 170, 460)));
    if (t >= WINGS_FROM_MS && off < 1) {
      const up = seg(t, WINGS_FROM_MS, OPEN_MS);
      wing(target, g, ramp, -f, HERS[0], HERS[1], up, off);
      wing(target, g, ramp, f, roomy(g, f, WING), Math.max(0.75 * g.k, roomy(g, f, WING)), up, off);
    }
    if (t < BOLT_MS) bolt(target, g, ramp, f, t < 34 ? 7 : 5.5);
    flash(target, g, ramp, t);
    if (t >= 170 && gone < 0.5) leftover(target, g, ramp, t);
    if (t < 30) disc(target, g.x + 0.5, g.y + 0.5, 2, at(ramp, L.white));
  },
};

/**
 * The long axe comes over: a thin bright crescent that ends where the blade goes into the floor. Plain steel, so that the lightning is the only light.
 * It is there with the drawing of the hit, not before: until then the axe is still behind her back.
 */
export const axeFall: FxEffect<CutParams> = {
  name: 'axe-fall',
  durationMs: () => 110,
  draw(target, t, p) {
    if (t < SLASH_CONTACT_MS || t >= 110) return;
    const ramp = fitRamp(p.ramp);
    const f = p.dir > 0 ? 1 : -1;
    const head = outCubic(seg(t, 0, 60));
    const tail = inQuad(seg(t, 40, 110));
    if (head - tail < 0.03) return;
    const [from, to, r] = [-1.3, 0.32, 43]; // from above in front of her: her own face stays free
    const all = to - from;
    arcBand(crumbling(target, seg(t, 70, 110), 3), {
      cx: p.hit.x - f * r * Math.cos(to) + 0.5, cy: p.hit.y - r * Math.sin(to) + 0.5, radius: r, sy: 1, rot: 0,
      from: f > 0 ? from + all * tail : Math.PI - from - all * tail, span: f * all * (head - tail),
      width: (v) => 6.5 * clamp01(v * 1.2) ** 1.5 * (0.3 + 0.7 * clamp01((1 - v) * 9)),
      paint: (q) => at(ramp, q < 0.3 ? L.hot : q < 0.65 ? L.bright : L.body),
    });
  },
};
