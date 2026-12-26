/**
 * shadowmancer: his own shadow. A black pool spreads at his feet and an arm grows out of it, over in an arch, its fingers towards the enemy.
 * At `hit` it draws back, then shoots along the ground, longer and longer, rises under the target and closes its hand round it like a cage.
 *
 * Unlike all other casters the site is ON THE GROUND (20 cells in front of him, 1 above it). The shadow is black with a light edge: two cells
 * wide on the arm and one, but brighter, on the fingers. With a single dull line it was lost on dark enemies (abyssal_dragon).
 */
import type { PixelTarget } from '../../buffer';
import { at, L, type Ramp } from '../../color';
import { clamp, clamp01, lerp, outCubic, outQuad, seg, smoothstep } from '../../ease';
import { capsule } from '../../raster';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { crumbling, flat, inked, stroke } from '../enemy/brush';
import { HERO_FRACTION } from '../magicCircle';

/** the pool is this far behind the site (at his feet) and this wide on either side */
const FOOT = 14;
const POOL = 8;
const ARM = 0.8;
const HAND = 0.85;
/** this much of the long arm is out when it leaves */
const DRAWN = 0.24;
const GRAB_MS = 420;
/** the pool may not go deeper: only two rows are free below everybody's feet, and the last one touches the edge of the stage */
const UNDER = 0;
/** the round feet of the arms stand this far above the ground, else they stick out below the pool and the stage cuts them flat */
const FOOT_UP = 3.5;

/** A finger: where it begins (along the hand, across it), its angle, the lengths of its two parts, how the second is bent; and what closing adds. */
type Finger = readonly [along: number, across: number, angle: number, first: number, second: number, bend: number, close: number];
/** the palm towards us: the fingers go out and close in again */
const CAGE: readonly Finger[] = [
  [2, -3, -1.35, 5.5, 6, 1, 0.5],
  [7, -3, -0.62, 7, 6.5, 0.55, 0.95],
  [8, -0.8, -0.16, 8, 7, 0.1, 0.9],
  [7.6, 1.4, 0.3, 7.6, 6.5, -0.25, -0.95],
  [6, 3.2, 0.82, 6, 6, -0.6, -0.9],
];
/** seen from the side, reaching: all fingers a little bent, the thumb below */
const REACH: readonly Finger[] = [
  [3, 2.6, 0.95, 4.5, 4.5, -0.55, -0.4],
  [7, -2.8, -0.5, 6, 6, 0.5, 0.7],
  [8, -1, -0.16, 7, 6.5, 0.45, 0.7],
  [7.5, 1, 0.2, 6.5, 6, 0.4, 0.7],
  [6.4, 2.5, 0.56, 5.4, 5, 0.35, 0.7],
];
interface Grip {
  fingers: readonly Finger[];
  size: number;
  /** 0 open … 1 shut */
  curl: number;
  edge?: number;
}

/** A hand from its wrist `w` in direction `a`; `side` = which way the thumb is; `live` = the clock of its small movements. */
function hand(target: PixelTarget, ramp: Ramp, w: Point, a: number, side: 1 | -1, g: Grip, live: number): void {
  const [c, s, k] = [Math.cos(a), Math.sin(a), g.size];
  const q = (u: number, r: number): Point => ({ x: w.x + (c * u - s * r * side) * k, y: w.y + (s * u + c * r * side) * k });
  const black = at(ramp, L.shadow);
  const spread = g.fingers === CAGE ? 1 - 0.2 * g.curl : 1;
  inked(target, at(ramp, g.edge ?? L.hot), (b) => {
    for (const lit of [false, true]) {
      if (!lit) {
        const [p0, p1] = [q(-1, 0), q(6, 0)];
        capsule(b, p0.x, p0.y, p1.x, p1.y, (v) => (2.3 + 1.9 * v) * k, black);
      }
      g.fingers.forEach(([u, r, angle, first, second, bend, close], n) => {
        const f = angle * spread + 0.07 * Math.sin(live / 110 + n * 1.3);
        const f2 = f + bend + close * g.curl;
        const joint: P2 = [u + Math.cos(f) * first, r + Math.sin(f) * first];
        const shift = lit ? -0.55 : 0; // a dull light along the first part
        const [p0, p1, p2] = [q(u, r + shift), q(joint[0], joint[1] + shift), q(joint[0] + Math.cos(f2) * second, joint[1] + Math.sin(f2) * second)];
        capsule(b, p0.x, p0.y, p1.x, p1.y, () => (lit ? 0.5 : Math.max(0.85, 1.35 * k)), at(ramp, lit ? L.dim : L.shadow));
        if (!lit) capsule(b, p1.x, p1.y, p2.x, p2.y, (v) => Math.max(0.5, (1.25 - 0.85 * v) * k), black);
      });
    }
  });
  const [p0, p1] = [q(-4.6, 0), q(1, 0)];
  capsule(target, p0.x, p0.y, p1.x, p1.y, () => Math.max(0.5, 1.5 * k), black); // no edge between arm and hand
}
type P2 = readonly [number, number];

/** An arm along a line, thick at its foot, thin at the wrist, with a double edge. */
function arm(target: PixelTarget, ramp: Ramp, pts: readonly Point[], k: number, upTo = 1): void {
  inked(target, at(ramp, L.bright), (rim) =>
    inked(rim, at(ramp, L.hot), (b) => {
      stroke(b, pts, (u) => (3.2 - 1.3 * Math.min(1, u * 1.2)) * k, () => at(ramp, L.shadow), upTo);
      stroke(b, pts.map((p) => ({ x: p.x - 0.6 * k, y: p.y - 0.6 * k })), () => 0.5, () => at(ramp, L.dim), upTo * 0.96);
    }),
  );
}

/** The pool from x0 to x1 on the ground at y. */
function pool(target: PixelTarget, ramp: Ramp, x0: number, x1: number, y: number, live: number): void {
  if (x1 - x0 < 1) return;
  const [m, r] = [(x0 + x1) / 2, (x1 - x0) / 2];
  inked(target, at(ramp, L.bright), (b) => {
    for (let x = Math.floor(x0); x <= x1; x++) {
      const h = 2.2 * Math.sqrt(Math.max(0, 1 - ((x + 0.5 - m) / (r + 0.5)) ** 2)) + 0.5 * Math.sin(x * 0.7 + live / 90);
      for (let j = Math.ceil(-h * 0.7); j <= Math.min(UNDER, h * 0.6); j++) b.put(x, y + j, at(ramp, L.shadow));
    }
  });
}
const poolAt = (target: PixelTarget, s: CastSite, wet: number, live: number): void => {
  const x = s.x - s.dir * FOOT;
  pool(target, s.ramp, x - POOL * wet, x + POOL * wet, s.y, live);
};

/** A smooth line through points. */
const smooth = (p: readonly Point[]): Point[] =>
  p.flatMap((q, i) => {
    if (i === p.length - 1) return [q];
    const [z, n, m] = [p[Math.max(0, i - 1)], p[i + 1], p[Math.min(p.length - 1, i + 2)]];
    const f = (v: number, a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * v + (2 * a - 5 * b + 4 * c - d) * v * v + (3 * b - a - 3 * c + d) * v ** 3);
    return [0, 0.25, 0.5, 0.75].map((v) => ({ x: f(v, z.x, q.x, n.x, m.x), y: f(v, z.y, q.y, n.y, m.y) }));
  });
/** `n` points at equal distances along the first `upTo` of a line */
function evenly(pts: readonly Point[], upTo: number, n: number): Point[] {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
  const whole = lens.reduce((a, b) => a + b, 0) * clamp01(upTo);
  const out: Point[] = [];
  let [i, done] = [0, 0];
  for (let k = 0; k < n; k++) {
    const goal = (whole * k) / (n - 1);
    while (i < lens.length - 1 && done + lens[i] < goal) done += lens[i++];
    const v = clamp01((goal - done) / (lens[i] || 1));
    out.push({ x: lerp(pts[i].x, pts[i + 1].x, v), y: lerp(pts[i].y, pts[i + 1].y, v) });
  }
  return out;
}
/** Arm and hand along a line; the hand goes on in the direction of its end. `level` = its wrist is bent: never far up, never into the ground. */
function reach(target: PixelTarget, s: CastSite, pts: readonly Point[], g: Grip, live: number, level = false): void {
  const [p, w] = [pts[pts.length - 2], pts[pts.length - 1]];
  const ahead = Math.atan2(w.y - p.y, (w.x - p.x) * s.dir);
  const a = level ? clamp(ahead, -0.35, 0.3) : ahead;
  arm(target, s.ramp, pts, ARM);
  hand(target, s.ramp, w, s.dir === 1 ? a : Math.PI - a, s.dir, g, live);
}
const STEPS = 26;

/** out of the pool, over, and down a little towards the enemy */
const ARCH: readonly P2[] = [[-14, -FOOT_UP], [-13, -8], [-9, -13], [-3, -12.5], [1, -10]];
const arch = (s: CastSite, live: number): Point[] => smooth(ARCH.map(([x, y]) => ({ x: s.x + 0.5 + s.dir * x, y: s.y + y + (y < 0 ? 0.8 * Math.sin(live / 150 + x) : 0) })));

/** the ground under the target; a target below the site (only in tests) is taken to stand 40 lower */
const groundAt = (s: CastSite, to: Point) => (s.y >= to.y + 8 ? s.y : to.y + 40);
/** the whole way of the long arm: out of the pool, low over the ground, up under the target */
function longWay(s: CastSite, to: Point): Point[] {
  const g = groundAt(s, to);
  const foot = s.x + 0.5 - s.dir * FOOT;
  const over = (v: number) => ({ x: lerp(s.x, to.x, v), y: lerp(s.y, g, v) - 8 });
  return smooth([
    { x: foot, y: s.y - FOOT_UP },
    { x: foot + s.dir * 2, y: s.y - 7 },
    { x: s.x - s.dir * 6, y: s.y - 9 },
    over(0.25),
    over(0.55),
    { x: to.x - s.dir * 9, y: g - 8 },
    { x: to.x - s.dir, y: lerp(g, to.y, 0.35) },
    { x: to.x + 0.5, y: to.y + 5 },
  ]);
}

export const shadowArm: CastLook = {
  name: 'shadow-arm',
  impactMs: GRAB_MS,
  arc: 0,

  unfold(target, s, t, motionMs, charge) {
    const w = writing(s.windowMs, t, 0, FIGURE_DONE);
    const up = outCubic(seg(w, 0.18, 1));
    const c = charge ? charging(s.windowMs, t) : 0;
    if (up > 0) reach(target, s, evenly(arch(s, motionMs), Math.max(0.05, up), STEPS), { fingers: REACH, size: HAND * Math.min(1, 0.3 + up), curl: 0.25 * c }, motionMs, true);
    poolAt(target, s, Math.max(0.15, outQuad(Math.min(1, w * 2.6))), motionMs);
  },

  release(target, s, u, motionMs) {
    if (u < HERO_FRACTION) {
      const white = flat(target, at(s.ramp, L.white));
      reach(white, s, evenly(arch(s, motionMs), 1, STEPS), { fingers: REACH, size: HAND, curl: 0.25 }, motionMs, true);
      return poolAt(white, s, 1, motionMs);
    }
    // it draws back into the pool a little and comes down to the ground
    const w = seg(u, HERO_FRACTION, 1);
    const from = evenly(arch(s, motionMs), 1 - 0.3 * Math.sin(Math.PI * w), STEPS);
    const to = evenly(longWay(s, s.aim ?? { x: s.x + s.dir * 60, y: s.y - 40 }), DRAWN, STEPS);
    const k = smoothstep(w);
    reach(target, s, from.map((p, i) => ({ x: lerp(p.x, to[i].x, k), y: lerp(p.y, to[i].y, k) })), { fingers: REACH, size: HAND, curl: 0.25 * (1 - w) }, motionMs, true);
    poolAt(target, s, 1, motionMs);
  },

  flight(target, s, f, tFlight) {
    const u = clamp01(tFlight / f.durationMs);
    // near the end it turns its palm towards us
    reach(target, s, evenly(longWay(s, f.to(tFlight)), lerp(DRAWN, 1, u ** 1.25), STEPS), { fingers: u > 0.86 ? CAGE : REACH, size: HAND, curl: 0 }, tFlight);
    poolAt(target, s, 1, tFlight);
  },

  missile(target, s, p, tFlight) {
    hand(target, s.ramp, { x: p.x - s.dir * 6, y: p.y }, s.dir === 1 ? 0 : Math.PI, s.dir, { fingers: REACH, size: HAND, curl: 0.2 }, tFlight);
  },

  impact(target, s, p, _velocity, t) {
    const g = groundAt(s, p);
    const crumbled = crumbling(target, seg(t, 290, GRAB_MS), s.seed);
    const out = t < 26 ? flat(crumbled, at(s.ramp, L.white)) : crumbled;
    if (t < 110) {
      // the rest of the long arm is drawn in after the hand, and the pool at his feet dries up
      const pts = longWay(s, p);
      arm(out, s.ramp, pts.slice(Math.floor(pts.length * 0.78 * outQuad(t / 110))), ARM);
      poolAt(out, s, 1 - t / 110, t);
    }
    const shut = t > 110 && t < 140;
    const w = {
      x: p.x + 0.5 + (t > 110 && t < 220 ? 0.8 * Math.sin(t / 8) : 0),
      y: p.y + 8 + 7 * smoothstep(seg(t, 150, 300)), // it pulls down
    };
    arm(out, s.ramp, [{ x: p.x - s.dir * 4, y: g - FOOT_UP - 1 }, { x: p.x + 0.5 - s.dir * 2 + 1.5 * Math.sin(t / 70), y: (g + w.y) / 2 }, w], 1.15);
    hand(out, s.ramp, w, -Math.PI / 2, s.dir, { fingers: CAGE, size: 1.25, curl: 0.62 * smoothstep(seg(t, 40, 125)), edge: shut ? L.white : L.hot }, t);
    pool(out, s.ramp, p.x - 15, p.x + 15, g, t);
    if (t < 26) target.put(p.x, p.y, at(s.ramp, L.white));
  },
};
