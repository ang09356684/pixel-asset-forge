/**
 * huntress: a living arrow. Its head is one broad leaf, its feathers are leaves, its shaft a green twig, so it is short and wide where
 * the archer's is long and thin. It grows on the drawn string: the twig shoots forward from the string to past the bow, the feathers
 * unfold, and last the bud at its end opens into the broad leaf; then she lets go. Where it lands two vines climb round the target,
 * leaf by leaf, and curl up at their ends: no thorns (those are dark_nun's and skeleton_knight's), no ring.
 *
 * Pixel (site.x, site.y) is a point on the line of the drawn arrow, 20 cells in front of the fingers on the string: so the whole arrow,
 * from the string to past the bow, is within the reach of a cast. Her own drawings hold no arrow.
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS, type Ramp } from '../../color';
import { TAU, clamp01, inQuad, lerp, outBack, outCubic, outQuad, seg } from '../../ease';
import { disc } from '../../raster';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { crumbling, flat, inked, trailPoint } from '../enemy/brush';
import { HERO_FRACTION } from '../magicCircle';
import type { FlightPath } from '../orb';

const TWIG = RAMPS.earth;
const VINE_MS = 460;

/** One leaf from its stalk to its point, `half` cells wide each side: light above the midrib, darker below, with veins. */
function leaf(target: PixelTarget, ramp: Ramp, a: Point, b: Point, half: number, drop = 0): void {
  const [vx, vy] = [b.x - a.x, b.y - a.y];
  const len = Math.hypot(vx, vy);
  if (len < 1.5) return;
  const [ux, uy] = [vx / len, vy / len];
  const up = ux >= 0 ? -1 : 1; // the side that faces the sky
  inked(target, at(ramp, L.shadow), (t) => {
    const R = Math.ceil(half + 1);
    for (let y = Math.floor(Math.min(a.y, b.y) - R); y <= Math.max(a.y, b.y) + R; y++) {
      for (let x = Math.floor(Math.min(a.x, b.x) - R); x <= Math.max(a.x, b.x) + R; x++) {
        const [px, py] = [x + 0.5 - a.x, y + 0.5 - a.y];
        const d = px * ux + py * uy;
        const o = (px * -uy + py * ux) * up;
        if (d < 0 || d > len) continue;
        const w = Math.max(0.5, half * Math.sin(Math.PI * (d / len) ** 0.72));
        if (Math.abs(o) > w) continue;
        const vein = half > 3 && Math.abs(o) > 0.5 && (Math.round(d - Math.abs(o) * 0.9) + 40) % 4 === 0;
        t.put(x, y, at(ramp, Math.max(L.dark, (Math.abs(o) <= 0.5 ? L.hot : vein ? L.dim : o > 0 ? L.bright : L.body) - drop)));
      }
    }
  });
}

/** The arrow, all of it and its head (cells). `p` in the functions below is the middle of the head. */
const HEAD = 17;
const LONG = 37;

/** How far it has grown (each 0..1): the twig, the two pairs of feathers, the leaf at its point. */
interface Grown {
  twig: number;
  rear: number;
  fore: number;
  head: number;
  /** how far the feathers stand off the twig: on the string they lie close, or they would be in her face */
  spread: number;
}
const WHOLE: Grown = { twig: 1, rear: 1, fore: 1, head: 1, spread: 1 };
const CLOSE = 0.5;

function arrow(target: PixelTarget, s: CastSite, p: Point, ux: number, uy: number, g: Grown = WHOLE, gleam = -1): void {
  const on = (d: number, o: number): Point => ({ x: p.x + 0.5 + ux * d - uy * o, y: p.y + 0.5 + uy * d + ux * o });
  const tip = HEAD / 2;
  const nock = tip - LONG;
  const end = lerp(nock + 5, tip - 6, g.twig);
  inked(target, at(TWIG, L.shadow), (t) => {
    const n = Math.ceil((end - nock) * 1.5);
    for (let i = 0; i <= n; i++) {
      const c = on(lerp(nock, end, i / n), 0);
      t.put(c.x, c.y, at(TWIG, L.bright));
      t.put(c.x, c.y + 1, at(TWIG, L.body));
    }
  });
  // feathers: two pairs of leaves, closed along the twig at first, then spread and swept back
  for (const [d, long, half, open] of [[nock + 7, 10, 2.5, g.rear], [nock + 13, 8, 2.1, g.fore]] as const) {
    if (open <= 0) continue;
    const lean = 0.62 * open * g.spread;
    for (const side of [-1, 1]) {
      const r = long * (0.45 + 0.55 * open);
      leaf(target, s.ramp, on(d, 0), on(d - Math.cos(lean) * r, side * Math.sin(lean) * r), half * (0.4 + 0.6 * open) * (0.6 + 0.4 * g.spread), side > 0 ? 1 : 0);
    }
  }
  // the bud on the end of the twig, then the leaf it opens into
  if (g.head > 0) leaf(target, s.ramp, on(tip - HEAD, 0), on(lerp(tip - HEAD + 8, tip, g.head), 0), lerp(1.8, 6, g.head));
  else leaf(target, s.ramp, on(end - 2, 0), on(end + 5, 0), 1.8);
  // light that runs along it from the string to the point
  if (gleam >= 0 && gleam <= 1) {
    const d = lerp(nock + 4, tip - 1, gleam);
    for (let i = -3; i <= 3; i++) {
      const c = on(d + i, 0);
      target.put(c.x, c.y, at(s.ramp, L.white));
    }
  }
}

/** On the string the middle of the head is this far in front of the site; when the string has let go of it, LOOSED. */
const NOCKED = 8;
const LOOSED = 25;
/** the flight begins ahead of the site and has made that up when it lands */
const lead = (tf: number): number => LOOSED * (1 - seg(tf, 0, 240));

const heading = (s: CastSite, f: FlightPath): [number, number] => {
  const to = f.to(f.durationMs);
  const [dx, dy] = [to.x - f.from.x, to.y - f.from.y];
  const d = Math.hypot(dx, dy) || 1;
  return d < 4 ? [s.dir, 0] : [dx / d, dy / d];
};

interface Vine {
  /** where it swings out first (radians), how often it goes round, how high it ends above the hit, how thick it is */
  phase: number;
  turns: number;
  high: number;
  thick: number;
  /** its leaves: where along it, how far they point up (radians), how long */
  leaves: readonly (readonly [v: number, lean: number, long: number])[];
}

/** They come out of the ground this far below the hit and swing this far to each side. A stout one and a thin one: a pair of a kind had eyes. */
const LOW = 27;
const SWING = 13;
const VINES: readonly Vine[] = [
  { phase: 3.5, turns: 0.8, high: 0, thick: 1.2, leaves: [[0.2, 0.2, 7], [0.5, 0.8, 8], [0.78, 0.1, 8]] },
  { phase: 0.35, turns: 1.45, high: 24, thick: 1.9, leaves: [[0.1, 0.1, 9], [0.25, 0.9, 9], [0.42, 0, 10], [0.58, 0.7, 10], [0.73, 0.2, 9], [0.87, 0.9, 7]] },
];

function vines(target: PixelTarget, s: CastSite, p: Point, grown: number, gone: number): void {
  const cx = p.x + 0.5;
  const drop = gone > 0.5 ? 1 : 0;
  const spot = (o: Vine, v: number): Point & { front: number } => {
    const a = TAU * o.turns * v + o.phase;
    return { x: cx + s.dir * Math.sin(a) * SWING * (1 - 0.3 * v * v), y: p.y + LOW - (LOW + o.high) * v, front: Math.cos(a) };
  };
  // round the back of the target it is thin and dark, in front of it thick and light
  const strand = (o: Vine, front: boolean) =>
    inked(target, at(s.ramp, L.shadow), (t) => {
      const n = 160;
      for (let i = 0; i <= n * grown; i++) {
        const v = i / n;
        const c = spot(o, v);
        if (c.front >= 0 !== front) continue;
        const r = (front ? o.thick : o.thick * 0.65) * (1 - 0.4 * v);
        disc(t, c.x, c.y, r, at(s.ramp, front ? L.body - drop : L.dim - drop));
        if (front) t.put(c.x, c.y - r * 0.7, at(s.ramp, L.bright - drop));
      }
    });
  for (const front of [false, true]) for (const o of VINES) strand(o, front);
  for (const o of VINES) {
    // leaves all the way up, outwards, each opening a moment after the vine has passed
    o.leaves.forEach(([v, lean, long], i) => {
      const open = outBack(clamp01((grown - v) * 5), 1.4);
      if (open <= 0.1) return;
      const c = spot(o, v);
      const side = c.x >= cx ? 1 : -1;
      leaf(target, s.ramp, c, { x: c.x + side * Math.cos(lean) * long * open, y: c.y - Math.sin(lean) * long * open }, long * 0.36 * Math.min(1, open), (i % 2) + drop);
    });
    // the end curls up, always the way the arrow flew
    const curl = clamp01((grown - 0.85) / 0.15);
    if (curl <= 0) continue;
    const c = spot(o, 1);
    const big = o.thick * 2.6;
    inked(target, at(s.ramp, L.shadow), (t) => {
      for (let i = 0; i <= 60 * curl; i++) {
        const a = (i / 60) * TAU * 1.25;
        const r = big * (1 - (i / 60) * 0.75);
        const [x, y] = [c.x + s.dir * (big - Math.cos(a) * r), c.y - Math.sin(a) * r];
        t.put(x, y, at(s.ramp, L.bright - drop));
        if (i < 24 && o.thick > 1.5) t.put(x + s.dir, y, at(s.ramp, L.body - drop));
      }
    });
  }
}

export const leafArrow: CastLook = {
  name: 'leaf arrow',
  impactMs: VINE_MS,
  arc: 0,
  otherRamps: [TWIG],

  unfold(target, s, t, _motionMs, charge) {
    const c = charge ? charging(s.windowMs, t) : 0;
    const grow = (a: number, b: number) => writing(s.windowMs, t, a, b);
    const g = { twig: outQuad(grow(0, 0.5)), rear: outCubic(grow(0.3, 0.6)), fore: outCubic(grow(0.42, 0.7)), head: outBack(grow(0.55, FIGURE_DONE), 1.2), spread: CLOSE };
    arrow(target, s, { x: s.x + s.dir * NOCKED, y: s.y }, s.dir, 0, g, c > 0.1 ? (c - 0.1) / 0.8 : -1);
  },

  release(target, s, u) {
    if (u < HERO_FRACTION) {
      arrow(flat(target, at(s.ramp, L.white)), s, { x: s.x + s.dir * NOCKED, y: s.y }, s.dir, 0, { ...WHOLE, spread: CLOSE });
      return;
    }
    const k = seg(u, HERO_FRACTION, 1);
    arrow(target, s, { x: s.x + s.dir * Math.round(lerp(NOCKED, LOOSED, outQuad(k))), y: s.y }, s.dir, 0, { ...WHOLE, spread: lerp(CLOSE, 1, k) });
  },

  flight(target, s, f, tf) {
    const [ux, uy] = heading(s, f);
    // leaves that come off it, tumbling down
    for (let k = 0; k * 45 <= tf; k++) {
      const q = (tf - k * 45) / 220;
      if (q <= 0.1 || q >= 1) continue;
      const c = trailPoint(f, k * 45, 0)!;
      const a = k * 2.1 + q * 4;
      const from = { x: c.x - ux * 12, y: c.y - uy * 12 + [-5, 4, -1][k % 3] + 9 * q * q };
      if ((from.x - s.x) * s.dir < 4) continue; // not over her own bow arm and face
      leaf(target, s.ramp, from, { x: from.x + Math.cos(a) * 5, y: from.y + Math.sin(a) * 4 }, 1.5, q > 0.6 ? 1 : 0);
    }
    // it leaves the string level and turns to its way in the first moments
    const a = Math.atan2(uy, ux * s.dir) * seg(tf, 0, 70);
    const p = trailPoint(f, tf, 0)!;
    arrow(target, s, { x: Math.round(p.x + ux * lead(tf)), y: Math.round(p.y + uy * lead(tf)) }, Math.cos(a) * s.dir, Math.sin(a));
  },

  missile(target, s, p, tf) {
    arrow(target, s, { x: p.x + s.dir * Math.round(lead(tf)), y: p.y }, s.dir, 0);
  },

  impact(target, s, p, velocity, t) {
    const d = Math.hypot(velocity.x, velocity.y) || 1;
    const gone = seg(t, 320, VINE_MS);
    const b = crumbling(target, gone, s.seed);
    if (t < 230) arrow(crumbling(target, inQuad(seg(t, 150, 230)), s.seed + 1), s, p, velocity.x / d, velocity.y / d);
    vines(b, s, p, outCubic(seg(t, 20, 210)), gone);
  },
};
