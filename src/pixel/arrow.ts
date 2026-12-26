/**
 * The flight of an arrow that is a picture (archer, goblin_archer), as a function of time. It starts on the very pixels of the arrow in the
 * bow, turns to the angle of its flight in the first 30 % (rotations made beforehand, so nothing is blurred) and ends with its tip on the target.
 */
import type { Box } from './layout';
import type { PixelAction, PixelProjectileSpec } from './manifest';

const TRAIL_COUNT = 7;
const TRAIL_SPACING = 3;
const TILT_EASE = 0.3;
type Vec = readonly [number, number];

export interface ArrowPose {
  image: PixelAction;
  frame: number;
  /** drawn mirrored: the pictures always point to the right */
  flip: boolean;
  /** top left corner on the stage, CSS px */
  left: number;
  top: number;
  /** squares of one sprite pixel behind it, the nearest first */
  trail: { left: number; top: number; colour: string; opacity: number }[];
}

export function arrowFlight(o: { spec: PixelProjectileSpec; scale: number; from: Box; to: { left: number; top: number }; durationMs: number; movingLeft: boolean }): (elapsedMs: number) => ArrowPose {
  const { spec, scale, from, to, durationMs, movingLeft } = o;
  const [base, rot] = [spec.image, spec.rotations];
  const [bw, bh] = base.cell;
  const cw = Math.max(bw, rot?.image.cell[0] ?? 0);
  const zero = rot ? rot.degrees.indexOf(0) : -1;
  const baseTip: Vec = rot && zero >= 0 ? rot.tips[zero] : [bw, bh / 2];
  const baseTail: Vec = rot && zero >= 0 ? rot.tails[zero] : [0, bh / 2];
  const half = Math.hypot(baseTip[0] - baseTail[0], baseTip[1] - baseTail[1]) / 2;
  const sign = movingLeft ? -1 : 1;
  const screenX = (x: number) => (movingLeft ? cw - x : x);
  const centreOf = (tip: Vec, tail: Vec): Vec => [screenX((tip[0] + tail[0]) / 2), (tip[1] + tail[1]) / 2];
  const shift = movingLeft ? bw - cw : 0;
  const start = centreOf(baseTip, baseTail);
  const c0: Vec = [start[0] + shift, start[1]];
  const tip0: Vec = [screenX(baseTip[0]) + shift, baseTip[1]];
  const tipEnd: Vec = [tip0[0] + (to.left - from.left) / scale, tip0[1] + (to.top - from.top) / scale];
  const exact = (Math.atan2(tipEnd[1] - tip0[1], Math.abs(tipEnd[0] - tip0[0]) + half) * 180) / Math.PI;
  const phi = rot ? rot.degrees.reduce((best, d) => (Math.abs(d - exact) < Math.abs(best - exact) ? d : best)) : 0;
  const rad = (phi * Math.PI) / 180;
  const c1: Vec = [tipEnd[0] - sign * half * Math.cos(rad), tipEnd[1] - half * Math.sin(rad)];
  const at = (k: number) => {
    const e = Math.min(1, k / TILT_EASE);
    const deg = phi * e * e * (3 - 2 * e);
    const best = rot ? rot.degrees.reduce((b, d, i) => (Math.abs(d - deg) < Math.abs(rot.degrees[b] - deg) ? i : b), zero) : zero;
    const turned = !!rot && best !== zero;
    const [tip, tail] = turned ? [rot.tips[best], rot.tails[best]] : [baseTip, baseTail];
    const centre = centreOf(tip, tail);
    const x = Math.round(c0[0] + (c1[0] - c0[0]) * k - centre[0]);
    const y = Math.round(c0[1] + (c1[1] - c0[1]) * k - centre[1]);
    return { turned, best, x, y, tail: [x + screenX(tail[0]), y + tail[1]] as Vec };
  };
  const dk = TRAIL_SPACING / (Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) || 1);
  const colours = spec.trailColours.length ? spec.trailColours : ['#ffffff'];
  return (elapsedMs) => {
    const k = durationMs > 0 ? Math.min(1, Math.max(0, elapsedMs / durationMs)) : 1;
    const p = at(k);
    const image = p.turned ? rot!.image : base;
    return {
      image,
      frame: p.turned ? p.best : 0,
      flip: movingLeft,
      left: from.left + (p.x + (movingLeft ? cw - image.cell[0] : 0)) * scale,
      top: from.top + p.y * scale,
      trail: Array.from({ length: TRAIL_COUNT }, (_, i) => ({ i, kk: k - (i + 1) * dk })).filter(({ kk }) => kk >= 0).map(({ i, kk }) => {
        const [tx, ty] = at(kk).tail;
        return { left: from.left + (Math.round(tx) - sign) * scale, top: from.top + (Math.round(ty) - 1 + (i % 2)) * scale, colour: colours[i % colours.length], opacity: Math.round(((0.85 * (TRAIL_COUNT - i)) / TRAIL_COUNT) * 100) / 100 };
      }),
    };
  };
}
