/**
 * summoner: a spirit wolf. A small round hole opens at the head of her staff, and the wolf climbs out of it nose first, forepaws reaching,
 * mane and tail burning. At `hit` it leaps, the hole shuts behind it, it runs to the target and strikes: what stays is the print of one paw,
 * with flames leaving it upwards. Its body is dark and its rim is light, so that it can be seen on dark enemies as well.
 */
import { masked, type PixelTarget } from '../../buffer';
import { at, L, RAMPS, type Ramp } from '../../color';
import { TAU, clamp01, lerp, outBack, outCubic, outQuad, seg, smoothstep } from '../../ease';
import { capsule, disc } from '../../raster';
import { randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { crumbling, flat, inked, tongue } from '../enemy/brush';
import { HERO_FRACTION } from '../magicCircle';
import { flightPoint } from '../orb';

/** cells from the wolf's middle: x forwards, y down */
type P = readonly [x: number, y: number];
type Flame = readonly [root: P, tip: P, bend: number, width: number];
interface Pose {
  /** rump, back, chest; each with its half width */
  spine: readonly (readonly [number, number, number])[];
  head: P;
  nose: P;
  /** hip or shoulder, knee, paw; true = on the far side */
  legs: readonly (readonly [P, P, P, boolean])[];
  tail: readonly Flame[];
  mane: readonly Flame[];
}
/** all four legs stretched */
const LEAP: Pose = {
  spine: [[-9, 1, 3.2], [-2, 0, 3], [6, -1, 4]],
  head: [13, -6],
  nose: [19, -4],
  legs: [[[6, 1], [13, 4], [19, 5], false], [[5, 2], [10, 7], [16, 9], true], [[-10, 2], [-15, 5], [-21, 6], false], [[-8, 3], [-12, 8], [-18, 11], true]],
  tail: [[[-11, -1], [-27, -7], 4, 3.4], [[-11, 0], [-25, 0], -3, 2.6], [[-10, -2], [-20, -11], 3, 2.4]],
  mane: [[[8, -5], [-3, -10], 3, 2.6], [[4, -3], [-8, -7], 2, 2.2], [[10, -8], [2, -14], 2, 2]],
};
/** all four under it */
const GATHER: Pose = {
  spine: [[-8, 0, 3.4], [-1, -3, 3.2], [6, -1, 4]],
  head: [13, -5],
  nose: [19, -3],
  legs: [[[6, 2], [11, 5], [9, 10], false], [[5, 2], [8, 6], [4, 9], true], [[-8, 2], [-11, 6], [-7, 11], false], [[-9, 2], [-14, 5], [-12, 10], true]],
  tail: [[[-10, -2], [-25, -9], 4, 3.4], [[-10, 0], [-24, -2], -3, 2.6], [[-9, -3], [-18, -13], 3, 2.4]],
  mane: LEAP.mane,
};
/** the front half is out of the hole (which is at 0,0); the hind legs are still folded up inside it */
const CLIMB: Pose = {
  spine: [[0, 0, 2.2], [4, -2, 3.6], [8, -4, 4.4]],
  head: [14, -10],
  nose: [20, -8],
  legs: [[[9, -1], [14, 3], [20, 3], false], [[7, 0], [9, 6], [14, 10], true], [[0, 0], [-1, 1], [0, 2], false], [[0, 0], [-1, 0], [0, 1], true]],
  tail: [[[1, 0], [-9, -9], 3, 2.8], [[1, 1], [-11, 0], -3, 2.4], [[1, 2], [-7, 9], -3, 2.2]],
  mane: [[[9, -8], [-1, -16], 3, 2.8], [[6, -6], [-6, -12], 2, 2.2], [[11, -12], [4, -20], 2, 2]],
};
/** its head is through: the forelegs come along under the chin (stretched they would pass below the hole: a paw hanging in the air) */
const PEEK: Pose = { ...CLIMB, legs: [[[9, -1], [12, -3], [15, -5], false], [[7, 0], [9, -1], [12, -3], true], CLIMB.legs[2], CLIMB.legs[3]] };
const STRIDE_MS = 170;
const HOLE = 6;
/** which way it climbs out */
const OUT = { x: 0.84, y: -0.54 };
const PAW_MS = 360;
/** cells it stays short of the hole's middle while it waits (its paws would be on the nearest enemies' heads), and how far it draws back for the leap */
const SHORT = 3;
const CROUCH = 2;

const mix = (a: P, b: P, u: number): P => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
const mixFlame = (a: Flame, b: Flame, u: number): Flame => [mix(a[0], b[0], u), mix(a[1], b[1], u), lerp(a[2], b[2], u), lerp(a[3], b[3], u)];
function blend(a: Pose, b: Pose, u: number): Pose {
  return {
    spine: a.spine.map((s, i) => [lerp(s[0], b.spine[i][0], u), lerp(s[1], b.spine[i][1], u), lerp(s[2], b.spine[i][2], u)] as const),
    head: mix(a.head, b.head, u),
    nose: mix(a.nose, b.nose, u),
    legs: a.legs.map((l, i) => [mix(l[0], b.legs[i][0], u), mix(l[1], b.legs[i][1], u), mix(l[2], b.legs[i][2], u), l[3]] as const),
    tail: a.tail.map((f, i) => mixFlame(f, b.tail[i], u)),
    mane: a.mane.map((f, i) => mixFlame(f, b.mane[i], u)),
  };
}
const gallop = (t: number): Pose => blend(LEAP, GATHER, 0.5 - 0.5 * Math.cos((t / STRIDE_MS) * TAU));

/** The wolf with its middle at `o`. `t` = the clock of its flames, `size` 1 = 46 cells from tail to nose at full stretch. */
function wolf(target: PixelTarget, ramp: Ramp, o: Point, dir: 1 | -1, pose: Pose, t: number, size = 1): void {
  const q = ([x, y]: P): Point => ({ x: o.x + 0.5 + dir * x * size, y: o.y + 0.5 + y * size });
  const flick = (i: number) => Math.sin(t / 55 + i * 2.1);
  inked(target, at(ramp, L.dark), (b) => {
    [...pose.tail, ...pose.mane].forEach(([root, end, bend, w], i) => {
      const tip: P = [end[0] + 1.5 * flick(i), end[1] + 1.8 * flick(i + 3)];
      tongue(b, q(root), q(tip), dir * (bend + flick(i)) * size, Math.max(0.6, w * size), (u) => at(ramp, u < 0.3 ? L.body : u < 0.75 ? L.bright : L.hot));
    });
  });
  const limb = (b: PixelTarget, [hip, knee, paw]: Pose['legs'][number], c: number) => {
    const [h, k, p] = [q(hip), q(knee), q(paw)];
    capsule(b, h.x, h.y, k.x, k.y, (u) => Math.max(0.6, (2.2 - u) * size), at(ramp, c));
    capsule(b, k.x, k.y, p.x, p.y, () => Math.max(0.6, 1.05 * size), at(ramp, c));
    disc(b, p.x + dir * 0.8 * size, p.y, 1.5 * size, at(ramp, c));
  };
  inked(target, at(ramp, L.bright), (b) => pose.legs.filter((l) => l[3]).forEach((l) => limb(b, l, L.shadow)));
  inked(target, at(ramp, L.hot), (b) => {
    const body = at(ramp, L.dark);
    pose.legs.filter((l) => !l[3]).forEach((l) => limb(b, l, L.dark));
    pose.spine.slice(1).forEach((s, i) => {
      const r = pose.spine[i];
      const [a, z] = [q([r[0], r[1]]), q([s[0], s[1]])];
      capsule(b, a.x, a.y, z.x, z.y, (u) => Math.max(0.7, lerp(r[2], s[2], u) * size), body);
    });
    const chest = pose.spine[pose.spine.length - 1];
    const [c, h, n] = [q([chest[0], chest[1]]), q(pose.head), q(pose.nose)];
    capsule(b, c.x, c.y, h.x, h.y, (u) => lerp(chest[2] * 0.85, 2.6, u) * size, body);
    disc(b, h.x, h.y, 3.1 * size, body);
    capsule(b, h.x, h.y, n.x, n.y, (u) => lerp(2.5, 1.1, u) * size, body);
    // two long ears, laid back
    for (const [dx, up] of [[-2.2, -7.5], [0.8, -7]] as const) {
      const [e0, e1] = [q([pose.head[0] + dx, pose.head[1] - 1.5]), q([pose.head[0] + dx - 3.4, pose.head[1] + up])];
      capsule(b, e0.x, e0.y, e1.x, e1.y, (u) => Math.max(0.5, (1.7 - 1.4 * u) * size), body);
    }
  });
  const eye = q([pose.head[0] + 1, pose.head[1] - 0.8]);
  for (let i = 0; i < 2; i++) target.put(Math.floor(eye.x) + dir * i, Math.floor(eye.y), at(RAMPS.holy, L.hot));
}

/** The hole, `open` 0..1: dark inside, three lights running round its rim. */
function hole(target: PixelTarget, s: CastSite, open: number, motionMs: number): void {
  if (open <= 0) return;
  const [cx, cy, r] = [s.x + 0.5, s.y + 0.5, HOLE * open];
  disc(target, cx, cy, Math.max(0.6, r - 1), (q) => at(s.ramp, q > 0.75 ? L.body : L.shadow));
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    target.put(Math.floor(cx + Math.cos(a) * (r + 0.4)), Math.floor(cy + Math.sin(a) * (r + 0.4)), at(s.ramp, Math.sin(a * 3 + motionMs / 60) > 0.2 ? L.hot : L.bright));
  }
}

/** Only what has come out of the hole: `back` = how far behind its middle one can see (the flames reach round it at the end). */
const cameOut = (target: PixelTarget, s: CastSite, back: number): PixelTarget =>
  masked(target, (x, y) => (x - s.x) * s.dir * OUT.x + (y - s.y) * OUT.y >= -back || Math.hypot(x - s.x, y - s.y) < HOLE - 0.5);

/** The hole and the wolf as far as it has come (0..1); `crouch` 0..1 = it draws back before the leap. */
function figure(target: PixelTarget, s: CastSite, open: number, come: number, crouch: number, motionMs: number): void {
  hole(target, s, open, motionMs);
  if (come <= 0) return;
  const inside = 17 * (1 - come) + SHORT + CROUCH * crouch;
  const o = { x: s.x - Math.round(s.dir * OUT.x * inside), y: s.y - Math.round(OUT.y * inside) };
  wolf(cameOut(target, s, lerp(-1, 30, smoothstep(seg(come, 0.7, 1)))), s.ramp, o, s.dir, blend(PEEK, CLIMB, smoothstep(seg(come, 0.65, 1))), motionMs, 1);
}

/** Small flames that it leaves behind on its way. */
function embers(target: PixelTarget, s: CastSite, where: (t: number) => Point, tFlight: number): void {
  for (let i = 0; i < 9; i++) {
    const born = i * 26;
    const age = tFlight - born;
    if (age < 26 || age > 150) continue;
    const p = where(born);
    const [x, y] = [p.x - s.dir * randRange(8, 20, s.seed, i, 1), p.y + randRange(-7, 9, s.seed, i, 2)];
    if ((x - s.x) * s.dir < 0) continue; // none beside her own face
    const h = 5 * (1 - age / 150) + 1;
    tongue(target, { x, y }, { x: x - s.dir * h * 0.6, y: y - h }, 0.6, h * 0.3, (u) => at(s.ramp, u < 0.4 && age < 90 ? L.hot : L.bright));
  }
}

/** The print of a paw: a pad with three lobes, four toes, four claws. Lit from the upper left, darker at the lower right. */
function paw(target: PixelTarget, ramp: Ramp, x: number, y: number, k: number, body: number): void {
  const paint = (cx: number, cy: number, r: number) => (_q: number, px: number, py: number) => {
    const d = (px - cx + (py - cy)) / r;
    return at(ramp, d < -0.75 ? L.white : d > 0.8 ? body - 1 : body);
  };
  inked(target, at(ramp, L.shadow), (b) => {
    const pad = paint(x, y + 5.5 * k, 7 * k);
    for (const [dx, dy, r] of [[0, 4, 4.6], [-4.8, 7.4, 3.3], [4.8, 7.4, 3.3], [0, 8, 3.4]] as const) disc(b, x + dx * k, y + dy * k, r * k, pad);
    for (const [dx, dy, r] of [[-11.5, -1.5, 2.5], [-4.6, -7.5, 2.8], [4.6, -7.5, 2.8], [11.5, -1.5, 2.5]] as const) {
      const toe = paint(x + dx * k, y + (dy - 0.6) * k, r * k);
      disc(b, x + dx * k, y + dy * k, r * k, toe);
      disc(b, x + dx * 1.02 * k, y + (dy - 1.8) * k, r * 0.75 * k, toe);
      capsule(b, x + dx * 1.08 * k, y + (dy - r - 1) * k, x + dx * 1.16 * k, y + (dy - r - 4) * k, (u) => (1.1 - 0.7 * u) * k, at(ramp, L.white));
    }
  });
}

export const spiritWolf: CastLook = {
  name: 'spirit-wolf',
  impactMs: PAW_MS,
  arc: -8,
  otherRamps: [RAMPS.holy],

  unfold(target, s, t, motionMs, charge) {
    const open = outBack(clamp01(0.3 + writing(s.windowMs, t, 0, 0.3)), 1.4);
    const c = charge ? charging(s.windowMs, t) : 0;
    figure(target, s, open, outCubic(writing(s.windowMs, t, 0.14, FIGURE_DONE)), outQuad(c), motionMs);
  },

  release(target, s, u, motionMs) {
    if (u < HERO_FRACTION) return figure(flat(target, at(s.ramp, L.white)), s, 1, 1, 1, motionMs);
    const w = seg(u, HERO_FRACTION, 1);
    hole(target, s, 1 - seg(w, 0.45, 1), motionMs);
    // the hind legs come out last: at the end of the release it is the first drawing of the gallop
    const back = (SHORT + CROUCH) * (1 - w);
    const o = { x: s.x - Math.round(s.dir * back), y: s.y + Math.round(back / 2) };
    wolf(cameOut(target, s, lerp(8, 30, w)), s.ramp, o, s.dir, blend(CLIMB, LEAP, outQuad(w)), motionMs, lerp(1, 0.95, w));
  },

  flight(target, s, f, tFlight) {
    embers(target, s, (t) => flightPoint(f, t), tFlight);
    const p = flightPoint(f, tFlight);
    wolf(cameOut(target, s, 30), s.ramp, { x: Math.round(p.x), y: Math.round(p.y) }, s.dir, gallop(tFlight), tFlight, 0.95);
  },

  missile(target, s, p, tFlight) {
    wolf(target, s.ramp, p, s.dir, gallop(tFlight), tFlight, 0.95);
  },

  impact(target, s, p, _velocity, t) {
    if (t < 30) return wolf(flat(target, at(s.ramp, L.white)), s.ramp, p, s.dir, LEAP, t, 1);
    const out = crumbling(target, seg(t, 215, PAW_MS), s.seed);
    if (t < 270) {
      for (let i = 0; i < 6; i++) {
        const x = p.x - 10 + i * 4;
        const h = 9 * outQuad(seg(t, 30, 190)) + 3 * Math.sin(t / 50 + i * 2);
        tongue(out, { x, y: p.y - 4 - (i % 2) * 3 }, { x: x - s.dir * 3, y: p.y - 11 - h }, 2, 2, (v) => at(s.ramp, v < 0.4 ? L.body : L.bright));
      }
    }
    // it comes down large and settles
    paw(out, s.ramp, p.x + 0.5, p.y + 0.5, lerp(1.4, 1.15, outQuad(seg(t, 30, 80))), t < 90 ? L.hot : L.bright);
  },
};
