/**
 * dark_nun: two brambles creep up both sides and close into a crown of thorns; an inverted cross drops into it. The
 * missile is the cross itself, black with a violet edge, spinning like a thrown blade. It lands as a snare: the crown
 * closes round the target with its thorns inwards.
 */
import type { PixelTarget } from '../../buffer';
import { at, L } from '../../color';
import { TAU, clamp01, inQuad, outBack, outCubic, seg, wrapAngle } from '../../ease';
import { checker } from '../../raster';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { HERO_FRACTION } from '../magicCircle';
import { crumbling, flat, inked, tongue, trailPoint, whiteSmear } from './brush';

const SNARE_IMPACT_MS = 420;
const THORNS = 10;
/** the vine lies this far inside the radius; the thorns reach the radius */
const VINE_IN = 3.5;

/** 0 at the bottom … 1 at the top, along either side. */
const creep = (a: number): number => {
  const d = Math.abs(wrapAngle(a - TAU / 4));
  return Math.min(d, TAU - d) / Math.PI;
};

interface Bramble {
  /** 0..1.17 from the bottom up both sides */
  grown: number;
  /** length of the thorns on the outside and on the inside of the vine */
  out: number;
  inward: number;
  drop?: number;
}

/** A closed vine of two strands wound round each other, with thorns. */
function bramble(target: PixelTarget, s: CastSite, p: Point, rv: number, o: Bramble): void {
  const cx = p.x + 0.5;
  const cy = p.y + 0.5;
  const c = (l: number) => at(s.ramp, Math.max(L.dark, l - (o.drop ?? 0)));
  const rim = (a: number, r: number): Point => ({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  inked(target, at(s.ramp, L.shadow), (t) => {
    for (let i = 0; i < THORNS; i++) {
      const a = TAU / 4 + ((i + 0.5) / THORNS) * TAU;
      const g = clamp01((o.grown - creep(a)) * 6);
      if (g <= 0) continue;
      const side = Math.cos(a) >= 0 ? -1 : 1; // hooked upwards on both sides
      if (o.out > 0) tongue(t, rim(a, rv), rim(a + side * 0.2, rv + o.out * g), 0, 1.5, (u) => c(u > 0.6 ? L.white : L.hot));
      if (o.inward > 0) tongue(t, rim(a, rv), rim(a + side * 0.25, rv - o.inward * g), 0, 1.4, (u) => c(u > 0.5 ? L.white : L.hot));
    }
    const n = Math.ceil(TAU * rv * 1.6);
    for (const strand of [0, 1]) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        if (creep(a) > o.grown) continue;
        const r = rv + Math.sin(a * 8 + strand * Math.PI) * 1.15;
        t.put(cx + Math.cos(a) * r, cy + Math.sin(a) * r, c(strand === 0 ? L.bright : L.body));
      }
    }
  });
}

function crown(target: PixelTarget, s: CastSite, R: number, grown: number): void {
  const k = R / s.radius;
  bramble(target, s, s, R - VINE_IN * k, { grown, out: VINE_IN * k + 0.5, inward: 0 });
}

/** The cross, upside down (y grows downwards, the crossbar is low), with splayed ends. */
const inCross = (x: number, y: number): boolean => {
  const [ax, bar] = [Math.abs(x), Math.abs(y - 3)];
  return (ax <= 1 && y >= -9 && y <= 9) || (bar <= 1 && ax <= 6) || (ax <= 2 && (y === -9 || y === 9)) || (bar <= 2 && ax === 6);
};

/** Turned by eighths, white-edged with a black heart. */
function cross(target: PixelTarget, s: CastSite, p: Point, turn: number, size: number, rim: number): void {
  const a = (turn * TAU) / 8;
  const [ca, sa] = [Math.cos(a), Math.sin(a)];
  const has = (x: number, y: number) => inCross(Math.round((x * ca + y * sa) / size), Math.round((-x * sa + y * ca) / size));
  const n = Math.ceil(10 * size);
  inked(target, at(s.ramp, rim), (t) => {
    for (let y = -n; y <= n; y++) {
      for (let x = -n; x <= n; x++) {
        if (!has(x, y)) continue;
        const edge = !has(x - 1, y) || !has(x + 1, y) || !has(x, y - 1) || !has(x, y + 1);
        t.put(p.x + x, p.y + y, at(s.ramp, edge ? (x + y <= 0 ? L.white : L.hot) : L.dark));
      }
    }
  });
}

/** Where the thrown cross was: a plain dark silhouette, the older the thinner. */
function ghost(target: PixelTarget, s: CastSite, p: Point, turn: number, age: number): void {
  const px: PixelTarget = { put: (x, y, c) => c && (age === 0 || checker(x, y)) && target.put(x, y, at(s.ramp, age === 0 ? L.dim : L.dark)) };
  cross(px, s, p, turn, 0.85 - age * 0.12, L.dim);
}
/** eighths of a turn, counter-clockwise for one thrown to the left */
const spinOf = (t: number, dir: 1 | -1): number => dir * Math.floor(t / 34);

export const thorns: CastLook = {
  name: 'thorns',
  impactMs: SNARE_IMPACT_MS,

  unfold(target, s, t, _motionMs, charge) {
    const c = charge ? charging(s.windowMs, t) : 0;
    crown(target, s, s.radius - (c > 0 && c < 0.5 ? 1 : 0), Math.max(0.05, 1.17 * writing(s.windowMs, t, 0, 0.72)));
    const fall = writing(s.windowMs, t, 0.62, FIGURE_DONE);
    if (fall > 0) cross(target, s, { x: s.x, y: s.y - Math.round(5 * (1 - inQuad(fall))) }, 0, 1, c > 0.4 ? L.body : L.shadow);
  },

  release(target, s, u) {
    if (u < HERO_FRACTION) {
      const white = flat(target, at(s.ramp, L.white));
      crown(white, s, s.radius, 1.17);
      cross(white, s, s, 0, 1, L.white);
      return;
    }
    const k = seg(u, HERO_FRACTION, 1);
    if (k < 0.75) crown(target, s, Math.max(7, s.radius * (1 - inQuad(k))), 1.17);
    cross(target, s, s, spinOf(u * 96, s.dir), 1, L.body);
  },

  flight(target, s, f, tf) {
    [102, 68, 34].forEach((back, i) => {
      const p = trailPoint(f, tf, back);
      if (p) ghost(target, s, p, spinOf(tf - back, s.dir), 2 - i);
    });
    cross(target, s, trailPoint(f, tf, 0)!, spinOf(tf, s.dir), 1, L.body);
  },

  missile(target, s, p, tf) {
    cross(target, s, p, spinOf(tf, s.dir), 1, L.body);
  },

  impact(target, s, p, velocity, t) {
    // the crown closes round the target, thorns inwards, with the cross branded in the middle; then it all breaks up
    const gone = seg(t, 240, SNARE_IMPACT_MS);
    const drop = Math.floor(gone * 3);
    if (t >= 24) {
      const shut = outBack(clamp01((t - 24) / 110), 2.2);
      const rv = 19 - 6 * shut + 1.5 * outCubic(gone);
      bramble(crumbling(target, gone, s.seed), s, p, rv, { grown: 1.17, out: 2.5, inward: 3 + 3.5 * clamp01(shut), drop });
    }
    if (t >= 30 && t < 250) cross(crumbling(target, seg(t, 150, 250), s.seed + 1), s, p, 0, 1, L.body);
    if (t < 30) whiteSmear(target, s.ramp, p, velocity, 4, (q, at0) => cross(q, s, at0, 0, 1, L.white));
  },
};
