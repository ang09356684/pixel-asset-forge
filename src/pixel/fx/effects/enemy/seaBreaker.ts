/**
 * tide_captain, who swings a ship's anchor and brings the sea with it.
 *
 * - anchorWake, the way of the anchor: a rope of water as thick as its arms, torn off in drops that hang down from it like a fringe.
 * - breaker, the hit: a wave gets up from the ground in front of the target, curls over with fingers of foam and comes down on it;
 *   what is left runs out flat along the ground. The wave is the hero, the hit itself only a short white splash.
 *
 * Water is nobody else's: frost_witch throws solid ice, ogre and rock_troll break the ground. The crest stays under the chin of the target.
 * (site: `p.hit` / `p.at` is the crown of the anchor, the lowest point of its curve, on the hit drawing; the wave stands on `p.groundY`.)
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L, type Packed } from '../../color';
import { clamp01, inQuad, lerp, outCubic, seg, smoothstep, wrapAngle } from '../../ease';
import { arcBand, disc } from '../../raster';
import { rand01, randRange } from '../../rng';
import type { FxEffect } from '../../types';
import { SLASH_HOLD_MS, SLASH_SWEEP_MS, slashPoint } from '../slash';
import { crumbling, inked, tongue } from './brush';
import { besideFace, type Aside, type CutParams } from './meleeCuts';
import type { BlowParams } from './meleeHits';

const HELD = SLASH_SWEEP_MS + SLASH_HOLD_MS;
const WAKE_MS = 330;
/** The water passes in front of the face and ends 2 px above the crown of the anchor, so that its two arms stay in sight. */
const WAKE: Aside = { ahead: 6, rise: -6, tall: 1 };
const PAST = -2;
/** The fringe is gone before it reaches the ground (px under the hit). */
const FALL = 30;
const DROPS = 16;

export const anchorWake: FxEffect<CutParams> = {
  name: 'anchor-wake',
  durationMs: () => WAKE_MS,
  draw(target: PixelTarget, t: number, swing: CutParams) {
    if (t < 0 || t >= WAKE_MS) return;
    const p = besideFace(swing, WAKE, swing.hit.y + PAST);
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const span = p.dir > 0 ? wrapAngle(p.to - p.from) : -wrapAngle(p.from - p.to);
    const V0 = 0.12;
    const head = V0 + (1 - V0) * outCubic(seg(t, 0, SLASH_SWEEP_MS));
    const tail = V0 + (1 - V0) * smoothstep(seg(t, HELD - 50, HELD + 90));
    const W = (p.width ?? 10) * 0.8;
    if (head - tail > 0.02) {
      inked(target, at(ramp, L.dark), (b) =>
        arcBand(b, {
          cx: p.centre.x + 0.5, cy: p.centre.y + 0.5, sy: p.sy ?? 0.8, rot: p.rot ?? 0,
          radius: p.radius + 1.5, from: p.from + span * tail, span: span * (head - tail),
          // swells and thins like a rope of water
          width: (v) => {
            const u = tail + v * (head - tail);
            return Math.max(1.5, W * Math.sin(Math.PI * clamp01(0.1 + 0.8 * v)) * (0.8 + 0.2 * Math.sin(u * 24 + seed)));
          },
          paint: (q, v) => {
            const u = tail + v * (head - tail);
            if (q < 0.26) return at(ramp, L.white);
            return at(ramp, Math.sin(u * 40 + q * 5) > 0.45 ? L.hot : q < 0.6 ? L.bright : L.body);
          },
        }),
      );
    }
    // the fringe: drops come off the inner side one after the other and fall
    for (let i = 0; i < DROPS; i++) {
      const v = V0 + (1 - V0) * ((i + rand01(seed, 71, i)) / DROPS);
      const age = t - SLASH_SWEEP_MS * v - 8;
      const life = randRange(150, 260, seed, 72, i);
      if (age < 0 || age >= life) continue;
      const from = slashPoint(p, p.from + span * v, p.radius - W * 0.7);
      const long = lerp(1, randRange(3, 6, seed, 73, i), seg(age, 0, 60)) * (1 - seg(age, life * 0.6, life));
      const y = from.y + 0.00065 * age * age;
      if (y > p.hit.y + FALL) continue;
      for (let j = 0; j < long + 1; j++) target.put(from.x, y - j, at(ramp, j === 0 ? L.white : j < 2 ? L.hot : L.bright));
      if (i % 3 === 0) target.put(from.x + 1, y, at(ramp, L.bright));
    }
  },
};

const HERO_MS = 30;
const BREAKER_MS = 430;
/** The outline of the wave in px: [towards the target from the hit, above the ground]. From the heel of the back along the crest to the tip of
 *  the lip, back inside the curl and down to the toe. */
type Outline = readonly (readonly [number, number])[];
const RISE: Outline = [[-15, 0], [-11, 5], [-6, 13], [-1, 20], [5, 24], [11, 23], [14, 18], [10, 19], [7, 16], [5, 11], [6, 5], [9, 2], [13, 0]];
const CURL: Outline = [[-21, 0], [-16, 9], [-10, 23], [-2, 35], [8, 41], [18, 38], [23, 29], [17, 32], [11, 29], [8, 21], [9, 11], [14, 4], [22, 0]];
const CRASH: Outline = [[-19, 0], [-13, 8], [-5, 18], [4, 24], [13, 24], [21, 17], [25, 6], [21, 7], [18, 9], [16, 7], [17, 4], [20, 1], [25, 0]];
const FLAT: Outline = [[-20, 0], [-14, 3], [-6, 5], [3, 6], [12, 6], [19, 5], [25, 2], [24, 1], [22, 2], [21, 1.5], [22, 1], [24, 0.5], [26, 0]];
/** The splash of the anchor: angle (0 = towards the target, positive = down), how far (px), which way it bends. */
const SPLASH = [[-0.3, 13, -2], [0.45, 11, 1.5], [1.3, 12, 1], [2.2, 9, -1], [2.8, 8, -1], [3.5, 9, 1.5]] as const;
const SPLASH_MS = 60;
const mix = (a: Outline, b: Outline, u: number): Outline => a.map((q, i) => [lerp(q[0], b[i][0], u), lerp(q[1], b[i][1], u)] as const);
/** Where the crest ends: up to here the outline is the outer side, from the tip of the lip on the inner side. */
const LIP = 6;

/** The outline as a dense line (Catmull-Rom); k says which piece it belongs to. */
function dense(o: Outline): { x: number; y: number; k: number }[] {
  const out: { x: number; y: number; k: number }[] = [];
  for (let i = 0; i < o.length - 1; i++) {
    const [a, b, c, d] = [o[Math.max(0, i - 1)], o[i], o[i + 1], o[Math.min(o.length - 1, i + 2)]];
    for (let n = 0; n < 6; n++) {
      const u = n / 6;
      const m = (j: 0 | 1) => b[j] + 0.5 * u * (c[j] - a[j] + u * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + u * (3 * (b[j] - c[j]) + d[j] - a[j])));
      out.push({ x: m(0), y: Math.max(0, m(1)), k: i + u });
    }
  }
  out.push({ x: o[o.length - 1][0], y: o[o.length - 1][1], k: o.length - 1 });
  return out;
}

export const breaker: FxEffect<BlowParams> = {
  name: 'breaker',
  durationMs: () => BREAKER_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= BREAKER_MS) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const f = p.forward;
    const ground = Math.floor(p.groundY ?? p.at.y + 46); // the lowest row the water may use
    const shape = t < 105 ? mix(RISE, CURL, outCubic(seg(t, 0, 105))) : t < 215 ? mix(CURL, CRASH, inQuad(seg(t, 140, 215))) : mix(CRASH, FLAT, outCubic(seg(t, 215, 330)));
    const line = dense(shape);
    const inside = (x: number, y: number) => {
      let on = false;
      for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
        const [a, b] = [line[i], line[j]];
        if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) on = !on;
      }
      return on;
    };
    const X = (x: number) => Math.floor(p.at.x + 0.5 + f * x);
    const Y = (y: number) => ground - Math.floor(y);
    const water = crumbling(target, seg(t, 250, BREAKER_MS), seed);
    const paint = (x: number, y: number): Packed => {
      if (t < HERO_MS) return at(ramp, L.white);
      let [d, k] = [99, 0];
      for (const q of line) {
        const e = Math.hypot(q.x - x, q.y - y);
        if (e < d) [d, k] = [e, q.k];
      }
      if (k > 2 && k < LIP + 0.6 && d < 1.7) return at(ramp, L.white); // foam along the crest
      if (k >= LIP + 0.6) return at(ramp, d < 1.4 ? L.dark : d < 3 ? L.dim : L.body); // the shadow inside the curl
      return at(ramp, d < 3 ? L.hot : Math.floor(d / 2.3 + 0.12 * y) % 2 ? L.body : L.bright); // streaks that follow the back
    };
    inked(water, at(ramp, L.shadow), (b) => {
      const xs = line.map((q) => q.x);
      const top = Math.max(...line.map((q) => q.y));
      for (let y = 0.5; y <= top + 1; y++) for (let x = Math.floor(Math.min(...xs)) + 0.5; x <= Math.max(...xs) + 1; x++) if (inside(x, y)) b.put(X(x), Y(y), paint(x, y));
      // fingers of foam: they reach out from the lip, forward and down
      if (t > 20 && t < 330) {
        for (let i = 0; i < 6; i++) {
          const q = line[Math.min(line.length - 1, Math.round((3.6 + i * 0.52) * 6))];
          const long = (i % 2 ? 2.4 : 4.2) * (1 - 0.6 * seg(t, 215, 330));
          const a = lerp(0.9, -0.9, i / 5) + 0.2 * Math.sin(t / 40 + i);
          for (let n = 0; n <= 3; n++) disc(b, X(q.x + (Math.cos(a) * long * n) / 3) + 0.5, Y(q.y + (Math.sin(a) * long * n) / 3) + 0.5, 1.9 - n * 0.35, at(ramp, n < 3 ? L.white : L.hot));
        }
      }
    });
    // the anchor goes in: a short white splash, tongues of water to both sides and down, none up at the face
    if (t < SPLASH_MS) {
      const out = outCubic(seg(t, 0, SPLASH_MS * 0.7));
      const gone = seg(t, SPLASH_MS * 0.5, SPLASH_MS);
      const c = { x: p.at.x + 0.5, y: p.at.y + 0.5 };
      inked(target, at(ramp, L.dim), (b) => {
        for (const [a, far, bend] of SPLASH) {
          const point = (r: number) => ({ x: c.x + f * Math.cos(a) * r, y: c.y + Math.sin(a) * r + 4 * out * out });
          tongue(b, point(far * 0.8 * gone), point(far * (0.55 + 0.45 * out)), bend * f, 3 * (1 - 0.7 * gone), (u) => at(ramp, t < HERO_MS || u < 0.6 ? L.white : L.hot));
        }
        if (gone < 0.4) disc(b, c.x, c.y, 4.5 - 6 * gone, at(ramp, L.white));
      });
    }
    // spray: thrown up where the crest comes down, back towards her, never towards the edge of the stage
    for (let i = 0; i < 14; i++) {
      const born = i < 5 ? 10 : 165 + 8 * (i % 5);
      const age = t - born;
      const life = randRange(150, 230, seed, 81, i);
      if (age < 0 || age >= life) continue;
      const x0 = i < 5 ? 0 : randRange(6, 20, seed, 82, i);
      const y0 = i < 5 ? ground - p.at.y : randRange(6, 20, seed, 85, i);
      const x = x0 + (i < 5 ? randRange(-0.09, 0.03, seed, 83, i) : randRange(-0.1, 0.03, seed, 83, i)) * age;
      const y = y0 + randRange(0.03, 0.12, seed, 84, i) * age - 0.0007 * age * age;
      if (y < 0) continue;
      const c = at(ramp, age < life * 0.6 ? L.white : L.hot);
      const [px, py] = [X(x), Y(y)];
      target.put(px, py, c);
      target.put(px, py + 1, c);
      if (i % 2) target.put(px + 1, py + 1, at(ramp, L.bright));
    }
  },
};
