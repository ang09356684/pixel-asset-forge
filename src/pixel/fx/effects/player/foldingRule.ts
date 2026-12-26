/**
 * scholar: geometry. Out of the brass end of his slide rule comes a folding rule of blue-green glass, with its scale cut into it.
 * It is swung open leg by leg at brass joints, the ends sticking out past them, into a triangle that is not quite closed (closed, it
 * was a play button) and points at the target. It folds up again and leaves as light: the rule opened out dead straight.
 * Where it lands the point is plotted: two axes and a grid run out from it and are rubbed out again. No circle, no arc.
 */
import type { PixelTarget } from '../../buffer';
import { at, L } from '../../color';
import { TAU, inQuad, lerp, outCubic, seg, smoothstep } from '../../ease';
import { disc } from '../../raster';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { HERO_FRACTION } from '../magicCircle';
import { inked } from '../enemy/brush';
import { flightEase } from '../orb';

/** The joints lie this far from the hand, so a leg is this long from joint to joint; the wood goes on past the joints. */
const JOINTS = 11.8;
const LEG = JOINTS * Math.sqrt(3);
const PAST = 5;
/** two legs of a folded rule open by this much; the first one is drawn at this angle, up from the way the spell goes */
const OPEN = TAU / 6;
const RISE = TAU / 12;
/** the slide rule in his hands points up by this much (scholar's hold and release drawings) */
const TILT = (28 / 360) * TAU;
/** the last leg is swung this much too far: it misses the first one, and the figure stays a folded rule, not a triangle */
const WIDER = 1.36;
/** cells between two marks of the scale: one cell long, every fourth three, as on the slide rule in his drawings; rows across the rule, from its brass edge to the other one */
const MARK = 3;
const WIDE = 5;
const PIN = 2.3;
/** the point of light at the end of the slide rule */
const SPOT = 1.9;

/** The face of the rule at d along it and row r across it (0 = the brass edge). */
function face(d: number, r: number): number {
  if (r === 0) return L.hot;
  const k = Math.round(d);
  if (k % MARK === 0 && r <= (k % (MARK * 4) === 0 ? 3 : 1)) return L.dark;
  return r === WIDE - 1 ? L.body : L.bright;
}

/** One leg from joint a to joint b, its brass edge on the outside; `lit` = where a glint is on it. */
function leg(b: PixelTarget, s: CastSite, from: Point, to: Point, white: boolean, lit = -9): void {
  const [vx, vy] = [to.x - from.x, to.y - from.y];
  const len = Math.hypot(vx, vy) || 1;
  const [ux, uy] = [vx / len, vy / len];
  const R = Math.ceil(len / 2 + WIDE + PAST);
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  for (let y = Math.floor(mid.y - R); y <= mid.y + R; y++) {
    for (let x = Math.floor(mid.x - R); x <= mid.x + R; x++) {
      const [px, py] = [x + 0.5 - from.x, y + 0.5 - from.y];
      const d = px * ux + py * uy;
      const r = Math.floor(WIDE / 2 - (px * -uy + py * ux) * s.dir);
      if (d >= 0 && d <= len + PAST && r >= 0 && r < WIDE) b.put(x, y, at(s.ramp, white || Math.abs(d - lit) < 1.6 ? L.white : face(d, r)));
    }
  }
}

/** A brass joint with its pin; also the point of light at the end of the slide rule and the plotted point. */
function joint(target: PixelTarget, s: CastSite, p: Point, r: number, white = false): void {
  inked(target, at(s.ramp, L.shadow), (b) => {
    disc(b, p.x, p.y, r, at(s.ramp, white ? L.white : L.hot));
    if (r > 1.9) disc(b, p.x, p.y, r - 1.4, at(s.ramp, L.white));
  });
}

interface Rule {
  /** 0..1 of the first leg's length */
  grown: number;
  /** 0 = lies folded on the leg before … 1 = opened: the second leg, the third one */
  second: number;
  third: number;
  /** 0 = the first leg lies in line with the slide rule, from `behind` cells before the end of it … 1 = the figure has that end in its middle */
  settled: number;
  behind?: number;
  /** angle of the first leg */
  rise?: number;
  white?: boolean;
  glint?: number;
}

/** Three legs in a chain, each lying on the one before until it is swung open. */
function rule(target: PixelTarget, s: CastSite, { grown, second, third, settled, behind = 3, rise = RISE, white = false, glint = -9 }: Rule): void {
  const len = LEG * grown;
  const go = (p: Point, a: number): Point => ({ x: p.x + s.dir * Math.cos(a) * len, y: p.y - Math.sin(a) * len });
  const a = { x: s.x + 0.5 - s.dir * lerp(behind * Math.cos(rise), JOINTS / 2 - 1.5, settled), y: s.y + 0.5 + lerp(behind * Math.sin(rise), LEG / 2 - 1, settled) };
  const b = go(a, rise);
  const back = rise + TAU / 2 - OPEN * second;
  const c = go(b, back);
  const e = go(c, back + TAU / 2 - OPEN * third);
  const legs = [[a, b, glint], [b, c, len - glint], [c, e, -9]] as const;
  legs.forEach(([p, q, lit], i) => {
    if (i < 1 || (i === 1 ? second : third) > 0) inked(target, at(s.ramp, L.shadow), (k) => leg(k, s, p, q, white, lit));
  });
  for (const p of third > 0 ? [a, b, c] : second > 0 ? [a, b, c] : [a, b]) {
    joint(target, s, p, PIN, white);
    if (!white) target.put(p.x, p.y, at(s.ramp, L.shadow));
  }
}

/** The beam starts on the brass end of the slide rule: from this far behind the hand to this far ahead of it. */
const [BEHIND, FRONT] = [2, 15];
/** The tip of the beam is this far ahead of the missile's own pixel; its tail follows it this much later. */
const LEAD = 6;
const TAIL_MS = 110;
/** … but it comes off the slide rule sooner: 220 ms after the hit he lowers the rule, and by then the light has left it. */
const OFF_MS = 66;
/** The middle of its front joint is this far behind its tip. */
const NOSE = 3;

/**
 * The beam: the folding rule opened out straight and turned to light, on the line through the hand with direction (ux, uy), from d0
 * to d1 (cells from the hand). The same scale in it, a round brass joint in front (a point made it a pencil, or an arrow) and
 * another one at every leg; as wide at its tail as anywhere else (a thin tail made it a sword).
 */
function beam(target: PixelTarget, s: CastSite, ux: number, uy: number, d0: number, d1: number, white = false): void {
  const on = (d: number): Point => ({ x: s.x + ux * d, y: s.y + uy * d });
  const [p, q] = [on(d0), on(d1 - NOSE)];
  inked(target, at(s.ramp, L.shadow), (b) => {
    for (let y = Math.floor(Math.min(p.y, q.y) - WIDE); y <= Math.max(p.y, q.y) + WIDE; y++) {
      for (let x = Math.floor(Math.min(p.x, q.x) - WIDE); x <= Math.max(p.x, q.x) + WIDE; x++) {
        const d = (x - s.x) * ux + (y - s.y) * uy;
        const r = Math.floor(((x - s.x) * -uy + (y - s.y) * ux) * s.dir + WIDE / 2);
        if (d < d0 || d > d1 - NOSE || r < 0 || r >= WIDE) continue;
        const l = face(d, r);
        b.put(x, y, at(s.ramp, white || l === L.bright ? L.white : l === L.body ? L.bright : l === L.dark ? L.dim : l));
      }
    }
  });
  for (let d = d1 - NOSE, front = true; front || d > d0 + 5; d -= LEG, front = false) {
    const c = on(d);
    joint(target, s, { x: c.x + 0.5, y: c.y + 0.5 }, front ? 3.3 : PIN, white);
    if (!white) target.put(c.x + 0.5, c.y + 0.5, at(s.ramp, L.shadow));
  }
}

/** Direction from the hand to p; straight ahead while it is still there. */
function towards(s: CastSite, p: Point): [ux: number, uy: number, d: number] {
  const [dx, dy] = [p.x - s.x, p.y - s.y];
  const d = Math.hypot(dx, dy);
  return d < 4 ? [s.dir, 0, d] : [dx / d, dy / d, d];
}

/** The grid: lines this far apart, so many on each side of an axis, and how far they go on past the last one. */
const GRID = 7;
const LINES = 2;
const REACH = GRID * LINES + 3;
export const PLOT_MS = 420;

/** The first moment: the two axes as thick white bars, shooting out and thinning. */
function cross(target: PixelTarget, s: CastSite, p: Point, reach: number, half: number): void {
  inked(target, at(s.ramp, L.shadow), (b) => {
    for (let i = -Math.round(reach); i <= Math.round(reach); i++) {
      const h = Math.round(half * (1 - 0.7 * (Math.abs(i) / reach)));
      for (let w = -h; w <= h; w++) {
        b.put(p.x + i, p.y + w, at(s.ramp, L.white));
        b.put(p.x + w, p.y + i, at(s.ramp, L.white));
      }
    }
  });
}

function grid(target: PixelTarget, s: CastSite, p: Point, reach: number, gone: number, level: number): void {
  for (const axis of [false, true]) {
    inked(target, at(s.ramp, L.shadow), (b) => {
      for (let k = -LINES; k <= LINES; k++) {
        if ((k === 0) !== axis || Math.abs(k * GRID) > reach) continue;
        for (let i = -Math.floor(reach); i <= reach; i++) {
          if (Math.max(Math.abs(i), Math.abs(k * GRID)) < gone) continue;
          const c = at(s.ramp, axis ? (level >= L.bright ? L.hot : L.bright) : level);
          b.put(p.x + k * GRID, p.y + i, c);
          b.put(p.x + i, p.y + k * GRID, c);
        }
      }
    });
  }
}

export const foldingRule: CastLook = {
  name: 'folding rule',
  impactMs: PLOT_MS,
  arc: 0,

  unfold(target, s, t, _motionMs, charge) {
    const w = (a: number, b: number) => writing(s.windowMs, t, a, b);
    const c = charge ? charging(s.windowMs, t) : 0;
    // the charge: light runs along the two long legs to the front joint
    const glint = c > 0 && c < 1 ? LEG * c : -9;
    const second = w(0.26, 0.6);
    rule(target, s, { grown: Math.max(0.12, outCubic(w(0, 0.3))), second: smoothstep(second), settled: smoothstep(second), rise: lerp(TILT, RISE, smoothstep(second)), third: smoothstep(w(0.54, FIGURE_DONE)) * WIDER, glint });
    if (c > 0) joint(target, s, { x: s.x + 0.5, y: s.y + 0.5 }, 1 + (SPOT - 1) * c);
  },

  release(target, s, u) {
    const k = seg(u, HERO_FRACTION, 1);
    if (k < 0.7) {
      const f = 1 - inQuad(k / 0.7);
      rule(target, s, { grown: 1, second: f, third: f * WIDER, settled: f, behind: 9, rise: RISE * f, white: k <= 0 });
      joint(target, s, { x: s.x + 0.5, y: s.y + 0.5 }, SPOT, true);
    } else beam(target, s, s.dir, 0, -BEHIND, FRONT, k < 0.85);
  },

  flight(target, s, f, tf) {
    const to = f.to(Math.min(tf, f.durationMs));
    const [ux, uy, far] = towards(s, to);
    const gone = (t: number) => far * flightEase(Math.max(0, t) / Math.max(1, f.durationMs));
    beam(target, s, ux, uy, gone(tf - lerp(OFF_MS, TAIL_MS, seg(tf, 125, 230))) - BEHIND, gone(tf) + lerp(FRONT, LEAD, seg(tf, 0, f.durationMs)));
  },

  missile(target, s, p) {
    const [ux, uy, d] = towards(s, p);
    beam(target, s, ux, uy, d - 24, d + LEAD);
  },

  impact(target, s, p, _velocity, t) {
    const [ux, uy, d] = towards(s, p);
    const reach = lerp(4, REACH, outCubic(seg(t, 10, 100)));
    const gone = t < 240 ? 0 : 3 + (REACH + 2) * seg(t, 240, PLOT_MS - 10);
    if (t >= 16) grid(target, s, p, reach, gone, t < 90 ? L.white : t < 210 ? L.bright : t < 320 ? L.body : L.dim);
    if (t < 40) beam(target, s, ux, uy, d - 34 * (1 - seg(t, 0, 48)), d + LEAD, true);
    if (t < 80) cross(target, s, p, lerp(9, REACH + 2, outCubic(seg(t, 0, 70))), lerp(4, 1, seg(t, 10, 80)));
    else if (t < 335) joint(target, s, { x: p.x + 0.5, y: p.y + 0.5 }, 3.3 * (1 - seg(t, 250, 340)));
  },
};
