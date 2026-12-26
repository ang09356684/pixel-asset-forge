/**
 * skeleton_soldier_1, the guardsman: capeCut is the thinnest edge of all, one clean line of steel, and behind it a fan of
 * dark red cloth, his torn cape swept along by the swing; it hangs in folds and drops. splitStar is the red star of his
 * shield, four long points and four short ones: it flashes over the target and is cut in two, level, as his sword lies.
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L, RAMPS } from '../../color';
import { TAU, clamp01, outCubic, seg, smoothstep, wrapAngle } from '../../ease';
import { arcBand } from '../../raster';
import { noise2 } from '../../rng';
import type { FxEffect } from '../../types';
import { SLASH_HOLD_MS, SLASH_SWEEP_MS } from '../slash';
import { crumbling, inked } from './brush';
import { besideFace, type Aside, type CutParams } from './meleeCuts';
import type { BlowParams } from './meleeHits';

const CLOTH = RAMPS.blood;
const HELD = SLASH_SWEEP_MS + SLASH_HOLD_MS;
const CAPE_MS = 340;

/** The edge passes in front of the face and stands out farthest at the belly. */
const CAPE: Aside = { ahead: 5, rise: -8, tall: 1 };

export const capeCut: FxEffect<CutParams> = {
  name: 'cape-cut',
  durationMs: () => CAPE_MS,
  draw(target: PixelTarget, t: number, swing: CutParams) {
    if (t < 0 || t >= CAPE_MS) return;
    const p = besideFace(swing, CAPE);
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const span = p.dir > 0 ? wrapAngle(p.to - p.from) : -wrapAngle(p.from - p.to);
    const base = { cx: p.centre.x + 0.5, cy: p.centre.y + 0.5, sy: p.sy ?? 0.8, rot: p.rot ?? 0 };
    const W = (p.width ?? 10) * 1.8;

    // the cloth: a little behind the blade, still there when the steel is gone, then it drops
    const late = outCubic(seg(t, 14, 14 + SLASH_SWEEP_MS)) * 0.97;
    const gone = smoothstep(seg(t, HELD, CAPE_MS)) * 0.9;
    const drop = Math.round(13 * seg(t, HELD, CAPE_MS) ** 2);
    if (late - gone > 0.03) {
      // cloth streams back: broad behind, narrow at the blade, so the target's face stays free
      const full = (v: number) => Math.sin(Math.PI * clamp01(0.08 + 0.86 * v ** 0.75)) ** 0.8;
      const cloth = crumbling(target, seg(t, HELD + 110, CAPE_MS) * 0.8, seed);
      inked(cloth, at(CLOTH, L.shadow), (b) => {
        arcBand(b, {
          ...base,
          cy: base.cy + drop,
          radius: p.radius - 4.5,
          from: p.from + span * gone,
          span: span * (late - gone),
          // a torn hem: long and short rags
          width: (v) => {
            const u = gone + v * (late - gone);
            const rag = Math.abs((((u * 5 + 0.1) % 1) + 1) % 1 - 0.5) * 2;
            return Math.max(1.5, W * full(u) * (0.3 + 0.7 * rag) * (1 - 0.35 * seg(t, HELD, CAPE_MS)));
          },
          // folds run from the blade to the hem and move with the swing
          paint: (q, v, x, y) => {
            const u = gone + v * (late - gone);
            const fold = Math.sin(u * 31 + q * 1.6 - t * 0.012) + 0.5 * (noise2(x * 0.3, y * 0.3, seed + 3) - 0.5);
            return at(CLOTH, fold > 0.98 ? L.bright : fold > 0.4 ? L.body : fold > -0.45 ? L.dim : L.dark);
          },
        });
      });
    }

    // the edge: a line of light, two pixels at its widest
    const head = outCubic(seg(t, 0, SLASH_SWEEP_MS));
    const tail = smoothstep(seg(t, HELD - 40, HELD + 90)) * 0.99;
    if (head - tail > 0.02) {
      inked(target, at(ramp, L.dark), (b) =>
        arcBand(b, {
          ...base,
          radius: p.radius + 1,
          from: p.from + span * tail,
          span: span * (head - tail),
          width: (v) => 1.05 + 1.2 * Math.sin(Math.PI * clamp01(0.05 + 0.9 * v ** 1.6)),
          paint: (_q, v) => at(ramp, v > 0.25 ? L.white : L.hot),
        }),
      );
    }
  },
};

const STAR_MS = 330;
/** The point that goes up at the face is shorter than the other three long ones. */
const UP = 0.68;

export const splitStar: FxEffect<BlowParams> = {
  name: 'split-star',
  durationMs: () => STAR_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= STAR_MS) return;
    const ramp = fitRamp(p.ramp);
    const k = p.size ?? 1;
    const grow = t < 30 ? 0.85 : t < 70 ? 1.1 : 1;
    const R = 15 * k * grow;
    const cool = t < 120 ? 0 : t < 200 ? 1 : 2;
    const cut = outCubic(seg(t, 75, 200));
    // the upper half slides back towards him along the blade, the lower one drops
    const halves = cut <= 0 ? [{ side: 0, x: 0, y: 0 }] : [
      { side: -1, x: Math.round(-p.forward * 10 * k * cut), y: -Math.round(2 * k * cut) + Math.round(9 * k * seg(t, 150, STAR_MS) ** 2) },
      { side: 1, x: Math.round(p.forward * 3 * k * cut), y: Math.round(2 * k * cut + 16 * k * seg(t, 110, STAR_MS) ** 2) },
    ];
    const b = crumbling(target, seg(t, 215, STAR_MS), p.seed ?? 1);
    for (const h of halves) {
      inked(b, at(ramp, L.shadow), (q) => {
        const reach = Math.ceil(R);
        for (let y = -reach; y <= reach; y++) {
          if (h.side && (h.side < 0 ? y > 0 : y <= 0)) continue; // the other half
          for (let x = -reach; x <= reach; x++) {
            // long points up, down and to the sides, short ones between them; straight edges to a narrow waist
            const r = Math.hypot(x, y);
            const turn = ((Math.atan2(y, x) / TAU) * 8 + 8) % 1;
            const i = Math.round((Math.atan2(y, x) / TAU) * 8 + 8) % 8;
            const off = Math.sin(Math.min(turn, 1 - turn) * (TAU / 8)) * r;
            const along = Math.cos(Math.min(turn, 1 - turn) * (TAU / 8)) * r;
            const tip = i % 2 ? R * 0.6 : i === 6 ? R * UP : R;
            const half = (i % 2 ? 2.8 : 4) * k * (1 - along / tip) + 0.25;
            if (along > tip || off > half) continue;
            const mid = off < half * 0.42;
            q.put(p.at.x + h.x + x, p.at.y + h.y + y, t < 30 ? at(ramp, L.white) : at(ramp, (r < 2.8 * k ? L.white : mid ? L.hot : (x < 0) === (y < 0) ? L.bright : L.body) - Math.min(cool, 2)));
          }
        }
      });
    }
    // the cut that parts them: level, thin, steel
    if (t >= 60 && t < 170) {
      const long = 18 * k * outCubic(seg(t, 60, 95));
      const w = 0.9 * (1 - seg(t, 100, 170));
      inked(target, at(RAMPS.steel, L.dark), (q) => {
        for (let d = -long; d <= long; d += 0.5) {
          const half = w * (1 - (Math.abs(d) / long) ** 2);
          for (let o = -half; o <= half; o += 0.5) q.put(p.at.x + 0.5 - p.forward * 4 * k + d, p.at.y + 0.5 + o, at(RAMPS.steel, L.white));
        }
      });
    }
  },
};
