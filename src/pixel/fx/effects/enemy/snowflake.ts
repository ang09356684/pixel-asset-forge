/**
 * frost_witch: a six-armed snowflake grows out of the hand and stands still (ice does not spin; only glints run along
 * it). The missile is a cluster of ice spears, as in the old art; it lands as a burst of crystals that then break off.
 */
import type { PixelTarget } from '../../buffer';
import { at, L } from '../../color';
import { TAU, clamp01, inQuad, outBack, outCubic, seg } from '../../ease';
import { diamond, dither, line } from '../../raster';
import { randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, type CastLook, type CastSite } from '../castLook';
import { HERO_FRACTION } from '../magicCircle';
import { crystal, facing, flat, inked, trailPoint, whiteSmear } from './brush';

const FROST_IMPACT_MS = 420;
const roundSym = (v: number): number => (v < 0 ? -Math.floor(-v + 0.5) : Math.floor(v + 0.5));

/** One arm's parts as fractions of the radius: side branches start here and are this long. */
const BRANCHES = [
  { at: 0.42, len: 0.26 },
  { at: 0.7, len: 0.24 },
] as const;

interface Growth {
  arms: number;
  branches: readonly [number, number];
  hexagon: number;
  tips: number;
}
const GROWN: Growth = { arms: 1, branches: [1, 1], hexagon: 1, tips: 1 };

function flake(target: PixelTarget, s: CastSite, R: number, g: Growth, glint: number): void {
  const px = (r: number, a: number): [number, number] => [s.x + roundSym(Math.cos(a) * r), s.y + roundSym(Math.sin(a) * r)];
  const arm = at(s.ramp, L.hot);
  const side = at(s.ramp, L.bright);
  inked(target, at(s.ramp, L.dark), (t) => {
    if (g.hexagon > 0) {
      for (let k = 0; k < 6; k++) {
        const a = -TAU / 4 + (k * TAU) / 6;
        const [x0, y0] = px(R * 0.32, a);
        const [x1, y1] = px(R * 0.32, a + TAU / 6);
        line(t, x0, y0, x1, y1, at(s.ramp, L.body), g.hexagon);
      }
    }
    for (let k = 0; k < 6; k++) {
      const a = -TAU / 4 + (k * TAU) / 6;
      const r0 = Math.max(2, R * 0.2);
      const [x0, y0] = px(r0, a);
      const [x1, y1] = px(r0 + (R - r0) * g.arms, a);
      BRANCHES.forEach((b, i) => {
        if (g.branches[i] <= 0) return;
        const [bx, by] = px(R * b.at, a);
        for (const turn of [-1, 1]) {
          const [ex, ey] = [bx + roundSym(Math.cos(a + (turn * TAU) / 6) * R * b.len), by + roundSym(Math.sin(a + (turn * TAU) / 6) * R * b.len)];
          line(t, bx, by, ex, ey, side, g.branches[i]);
        }
      });
      line(t, x0, y0, x1, y1, arm);
      if (g.tips > 0) diamond(t, x1, y1, 1, at(s.ramp, L.white));
      if (glint >= 0) {
        const [gx, gy] = px(R * (1 - glint * 0.8), a);
        diamond(t, gx, gy, 1, at(s.ramp, L.white));
      }
    }
  });
}

/** One long spear with two shorter ones behind it. (x, y) is a little behind the point. */
function spears(target: PixelTarget, s: CastSite, p: Point, size: number): void {
  const c = (l: number) => at(s.ramp, l);
  const X = p.x + 0.5;
  const Y = p.y + 0.5;
  inked(facing(target, p.x, s.dir), c(L.shadow), (t) => {
    crystal(t, { x: X + 1 * size, y: Y - 4 * size }, { x: X + 14 * size, y: Y - 5.5 * size }, 1.9 * size, 0.35, c(L.hot), c(L.bright), c(L.body));
    crystal(t, { x: X + 2 * size, y: Y + 4 * size }, { x: X + 12 * size, y: Y + 5 * size }, 1.7 * size, 0.35, c(L.bright), c(L.body), c(L.dim));
    crystal(t, { x: X - 9 * size, y: Y }, { x: X + 13 * size, y: Y }, 3.6 * size, 0.42, c(L.white), c(L.hot), c(L.body));
  });
}

export const snowflake: CastLook = {
  name: 'snowflake',
  impactMs: FROST_IMPACT_MS,

  unfold(target, s, t, motionMs, charge) {
    const w = (a: number, b: number) => writing(s.windowMs, t, a, b);
    const c = charge ? charging(s.windowMs, t) : 0;
    const arms = outCubic(w(0, 0.5));
    if (arms <= 0) {
      if (t >= 0) diamond(target, s.x, s.y, 1, at(s.ramp, L.white));
      return;
    }
    const glint = charge && c > 0 ? (c >= 1 ? (motionMs / 260) % 1 : c) : -1;
    flake(target, s, s.radius, { arms, branches: [w(0.3, 0.6), w(0.45, 0.78)], hexagon: w(0.6, 0.86), tips: w(0.8, 0.9) >= 1 ? 1 : 0 }, glint);
    if (c > 0) spears(target, s, s, 0.2 + 0.25 * c);
  },

  release(target, s, u) {
    if (u < HERO_FRACTION) {
      flake(flat(target, at(s.ramp, L.white)), s, s.radius, GROWN, -1);
      return;
    }
    const k = seg(u, HERO_FRACTION, 1);
    if (k < 0.75) flake(target, s, Math.max(4, s.radius * (1 - inQuad(k))), GROWN, -1);
    spears(target, s, s, 0.45 + 0.55 * k);
  },

  flight(target, s, f, tf) {
    // chips of ice: left hanging where it passed, then falling
    const every = 14;
    for (let k = Math.max(0, Math.floor((tf - 200) / every)); k * every <= tf; k++) {
      const age = tf - k * every;
      const p = trailPoint(f, k * every, 0)!;
      if (age >= 200) continue;
      const x = p.x - s.dir * randRange(6, 14, s.seed, 21, k);
      const y = p.y + randRange(-6, 6, s.seed, 22, k) + 0.00025 * age * age;
      if (Math.abs(x - f.from.x) > Math.abs(p.x - f.from.x) + 6) continue;
      if (age < 70 && k % 3 === 0) diamond(target, x, y, 1, at(s.ramp, L.hot));
      else target.put(x, y, at(s.ramp, age < 90 ? L.white : age < 150 ? L.bright : L.body));
    }
    spears(target, s, trailPoint(f, tf, 0)!, 1);
  },

  missile(target, s, p) {
    spears(target, s, p, 1);
  },

  impact(target, s, p, velocity, t) {
    // six long crystals and six short ones: the flake again, grown out of the target
    const n = 12;
    const grow = outBack(clamp01(t / 70), 1.2);
    const fall = Math.max(0, t - 190);
    for (let i = 0; i < n; i++) {
      const a = TAU / 4 + (i / n) * TAU + randRange(-0.1, 0.1, s.seed, 61, i);
      const long = i % 2 === 0;
      const len = (long ? randRange(15, 19, s.seed, 62, i) : randRange(7, 9, s.seed, 62, i)) * grow;
      // it stands for a moment, then every crystal breaks off, slides outwards and drops
      const out = 0.02 * fall * randRange(0.6, 1.4, s.seed, 63, i);
      const drop = 0.00022 * fall * fall;
      const from = fall > 0 ? 5 : 1;
      const at0 = { x: p.x + 0.5 + Math.cos(a) * (from + out), y: p.y + 0.5 + Math.sin(a) * (from + out) + drop };
      const at1 = { x: p.x + 0.5 + Math.cos(a) * (len + out), y: p.y + 0.5 + Math.sin(a) * (len + out) + drop };
      const gone = seg(t, 270, FROST_IMPACT_MS);
      const eaten: PixelTarget = gone > 0 ? { put: (x, y, c) => dither(Math.floor(x), Math.floor(y), 1.05 - gone) && target.put(x, y, c) } : target;
      const cold = Math.floor(gone * 2);
      const c = (l: number) => at(s.ramp, Math.max(L.dim, l - cold));
      inked(eaten, at(s.ramp, L.dark), (b) => crystal(b, at0, at1, (long ? 2.3 : 1.5) - (fall > 0 ? 0.3 : 0), 0.6, c(L.white), c(L.hot), c(L.body)));
    }
    // splinters
    for (let i = 0; i < 10; i++) {
      const life = randRange(180, 340, s.seed, 64, i);
      if (t < 30 || t >= life) continue;
      const a = randRange(0, TAU, s.seed, 65, i);
      const d = randRange(0.07, 0.13, s.seed, 66, i) * t;
      target.put(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d + 0.0002 * t * t, at(s.ramp, i % 2 ? L.white : L.hot));
    }
    if (t < 30) whiteSmear(target, s.ramp, p, velocity, 4, (b, q) => spears(b, s, q, 1));
  },
};
