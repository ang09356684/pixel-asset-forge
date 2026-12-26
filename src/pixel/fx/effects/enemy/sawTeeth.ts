/**
 * goblin_2: everything is his saw-toothed sword. sawSickle is a thin sickle of bone whose outer edge is a row of big teeth
 * with red points, like the spines of his helmet; the whole row is pulled through and gone. thornRip is what it leaves: a
 * wound torn open in notches, and thorns with red points that fly out of it and stick in the ground.
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L, RAMPS, type Packed, type Ramp } from '../../color';
import { clamp01, outCubic, seg, smoothstep, wrapAngle } from '../../ease';
import { arcBand } from '../../raster';
import { randRange } from '../../rng';
import type { FxEffect } from '../../types';
import { slashPoint, SLASH_HOLD_MS, SLASH_SWEEP_MS } from '../slash';
import { inked } from './brush';
import { besideFace, type Aside, type CutParams } from './meleeCuts';
import type { BlowParams } from './meleeHits';
import { tooth } from './polygon';

const HELD = SLASH_SWEEP_MS + SLASH_HOLD_MS;
const RED = RAMPS.blood;
const TEETH = 8;
const SAW_MS = 262;

/** Bone that ends in a dark red point: u 0 at the root … 1 at the tip, red from `from` on. */
const redPoint = (ramp: Ramp, u: number, from: number, cool: number): Packed =>
  u < from ? at(ramp, (u < from * 0.6 ? L.white : L.hot) - cool) : at(RED, u < from + (1 - from) * 0.4 ? L.body : L.dim);

/** The saw is pulled through in front of the face. */
const SAW: Aside = { ahead: 10, rise: -10, tall: 1 };

export const sawSickle: FxEffect<CutParams> = {
  name: 'saw-sickle',
  durationMs: () => SAW_MS,
  draw(target: PixelTarget, t: number, swing: CutParams) {
    if (t < 0 || t >= SAW_MS) return;
    const p = besideFace(swing, SAW);
    const ramp = fitRamp(p.ramp);
    const span = p.dir > 0 ? wrapAngle(p.to - p.from) : -wrapAngle(p.from - p.to);
    const head = outCubic(seg(t, 0, SLASH_SWEEP_MS));
    const tail = smoothstep(seg(t, HELD - 45, SAW_MS)) * 0.98;
    if (head - tail < 0.02) return;
    const cool = t < 85 ? 0 : t < 165 ? 1 : 2;
    const W = (p.width ?? 10) * 0.42;
    const shape = (v: number) => Math.sin(Math.PI * clamp01(0.06 + 0.9 * v ** 1.25));
    const back = p.radius - 7; // the back of the teeth; their points reach the blade's own circle
    const base = { cx: p.centre.x + 0.5, cy: p.centre.y + 0.5, sy: p.sy ?? 0.8, rot: p.rot ?? 0 };
    inked(target, at(ramp, L.shadow), (b) => {
      arcBand(b, {
        ...base,
        radius: back + 0.5,
        from: p.from + span * tail,
        span: span * (head - tail),
        width: (v) => Math.max(1.05, W * shape(tail + v * (head - tail))),
        paint: (q) => at(ramp, (q < 0.55 ? L.white : L.hot) - cool),
      });
      for (let i = 0; i < TEETH; i++) {
        const v = ((i + 0.5) / TEETH) * 0.95; // none on the very end
        const half = 0.5 / TEETH;
        if (v + half > head || v - half < tail) continue;
        const long = 3 + 7.5 * shape(v);
        const q = (u: number, r: number) => slashPoint(p, p.from + span * u, r);
        // hooked the way the blade goes
        tooth(b, q(v - half, back - 0.5), q(v + half, back - 0.5), q(v + half * 1.5, back + long), (u) => redPoint(ramp, u, 0.55, cool));
      }
    });
  },
};

const RIP_MS = 420;
/** the wound itself closes well before the thorns are gone */
const WOUND_MS = 215;
/** thorns: angle (0 = the way the attacker faces, negative = up), speed (px/ms), turns per second: none goes across the face */
const THORNS: readonly (readonly [number, number, number])[] = [
  [-2.15, 0.105, -2.2],
  [-2.75, 0.13, 1.6],
  [2.7, 0.085, -1.4],
  [0.95, 0.075, 1.8],
  [-1.72, 0.07, 1.1],
];

export const thornRip: FxEffect<BlowParams> = {
  name: 'thorn-rip',
  durationMs: () => RIP_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= RIP_MS) return;
    const ramp = fitRamp(p.ramp);
    const k = p.size ?? 1;
    const seed = p.seed ?? 1;
    // the wound: from the point of contact down and back towards him, torn open notch by notch the way the saw is pulled. The sword
    // comes in at the height of the collar, so only the first bit of it lies above that point: the face stays free
    const a = p.forward > 0 ? 2.2 : Math.PI - 2.2;
    const [ux, uy] = [Math.cos(a), Math.sin(a)];
    const below = 11 * k;
    const [mx, my] = [Math.round(p.at.x + ux * below), Math.round(p.at.y + uy * below)];
    const [cx, cy] = [mx + 0.5, my + 0.5];
    THORNS.forEach(([dir, v, turn], i) => {
      const life = RIP_MS - i * 20;
      if (t < 30 || t >= life) return;
      const speed = v * randRange(0.9, 1.1, seed, 81, i);
      const at1 = (ms: number) => {
        const d = 6 + 6 * outCubic(clamp01(ms / 80)) + speed * ms;
        return { x: cx + p.forward * Math.cos(dir) * d * k, y: cy + (Math.sin(dir) * d + 0.0007 * ms * ms) * k };
      };
      let q = at1(t);
      let spin = Math.atan2(Math.sin(dir), p.forward * Math.cos(dir)) + turn * (t / 1000) * 2 * Math.PI;
      if (p.groundY !== undefined && q.y > p.groundY - 3) {
        // it sticks in the ground, point down, where it came down
        let ms = t;
        while (ms > 30 && at1(ms).y > p.groundY - 3) ms -= 4;
        q = { x: at1(ms).x, y: p.groundY - 3 };
        spin = Math.PI / 2 + (i % 2 ? 0.5 : -0.4);
      }
      const len = (9.5 - (i % 3)) * k * (t > life - 60 ? 0.6 : 1);
      const [vx, vy] = [Math.cos(spin), Math.sin(spin)];
      const root = { x: q.x - (vx * len) / 2, y: q.y - (vy * len) / 2 };
      inked(target, at(ramp, L.shadow), (b) =>
        tooth(b, { x: root.x - vy * 2.1, y: root.y + vx * 2.1 }, { x: root.x + vy * 2.1, y: root.y - vx * 2.1 }, { x: q.x + (vx * len) / 2, y: q.y + (vy * len) / 2 }, (u) => redPoint(ramp, u, 0.5, t > life - 90 ? 1 : 0)),
      );
    });
    if (t >= WOUND_MS) return;
    const long = 15 * k * (1 - 0.75 * smoothstep(seg(t, 130, WOUND_MS)));
    const open = 5.6 * k * (t < 30 ? 0.6 : 1 - 0.8 * smoothstep(seg(t, 120, WOUND_MS)));
    const upTo = -long + 2 * long * outCubic(seg(t, 0, 45) * 0.6 + 0.4);
    const cool = t < 90 ? 0 : t < 160 ? 1 : 2;
    const notch = 6.5 * k;
    inked(target, at(ramp, L.shadow), (b) => {
      const reach = Math.ceil(long + 6);
      for (let y = -reach; y <= reach; y++) {
        for (let x = -reach; x <= reach; x++) {
          const s = x * ux + y * uy;
          if (s < -long || s > upTo) continue;
          const o = -x * uy + y * ux;
          // both lips are cut in steps, steep on one side like the teeth, and not opposite one another
          const saw = (((s / notch + (o < 0 ? 0.5 : 0)) % 1) + 1) % 1;
          const lip = open * (1 - (s / long) ** 2) * (0.4 + 0.6 * saw) + 0.6;
          const inside = lip - Math.abs(o);
          if (inside < 0) continue;
          b.put(mx + x, my + y, t < 30 ? at(ramp, L.white) : inside < 1.3 ? at(ramp, L.white - cool) : at(RED, inside < 2.4 ? L.dim : L.dark));
        }
      }
      if (t < 30) b.put(p.at.x, p.at.y, at(ramp, L.white));
    });
  },
};
