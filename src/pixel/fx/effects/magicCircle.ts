/**
 * Magic circle at a caster's emitter (staff tip).
 *
 * Unfold: drawn on by "pens" (outer and middle rings from the bottom both ways, inner ring the
 * other way round), tick marks appear as the pen passes, an inner figure is ruled edge by edge,
 * runes light one by one, then a fixed-length charge pulse (stepped halo, converging motes, the
 * orb seed at the centre). The write-on part is stretched so the whole unfold fills exactly the
 * window the caller gives (cast_start → hit); the structure is complete before the charge pulse.
 *
 * Collapse: 1–2 frames of the whole circle in white (hero frame), then every ring shrinks into the
 * centre (ease-in) while the orb grows there.
 *
 * Two looks:
 *  - 'rune': face-on circle, 3 rings, 16 ticks, hexagram, 8 glyph runes.
 *  - 'gate': the same circle seen at an angle (squashed horizontally, a vertical ellipse facing
 *    the target), 24 spinning spokes, rotating square, 4 studs, no glyphs.
 */
import type { PixelTarget } from '../buffer';
import { masked, recoloured } from '../buffer';
import { at, L, type Ramp } from '../color';
import { TAU, clamp01, inQuad, seg, wrapAngle } from '../ease';
import { checker, disc, ellipsePixels, line, sparkle, stamp } from '../raster';
import { noise2, rand01 } from '../rng';
import { fitPhases, track, trackTime, type Phase } from '../timeline';

export type CircleVariant = 'rune' | 'gate';

export interface CircleSpec {
  variant: CircleVariant;
  /** outer ring radius, sprite px */
  radius: number;
  /** squash of the circle's plane (gate: seen at an angle) */
  sx: number;
  sy: number;
  /** outer ring → middle ring distance */
  midGap: number;
  /** inner ring radius as a fraction of the outer radius */
  innerFrac: number;
  ticks: number;
  runes: number;
  studs: number;
  figure: 'hexagram' | 'square';
  /** turns per second of the outer features (inner figure turns the other way) */
  spin: number;
}

export function circleSpec(variant: CircleVariant, radius = 24): CircleSpec {
  return variant === 'rune'
    ? { variant, radius, sx: 1, sy: 1, midGap: 3, innerFrac: 0.54, ticks: 16, runes: 8, studs: 0, figure: 'hexagram', spin: 0.3 }
    : { variant, radius, sx: 0.42, sy: 1, midGap: 3, innerFrac: 0.6, ticks: 16, runes: 0, studs: 4, figure: 'square', spin: 0.55 };
}

/** Fixed length of the charge pulse at the end of the unfold. */
export const CHARGE_MS = 96;
/** Nominal write-on length (stretched to fill the window). */
export const WRITE_NOMINAL_MS = 380;

export type UnfoldPhaseName = 'write' | 'charge';

/** The unfold's two phases, filling exactly [0, windowMs]. */
export function unfoldPhases(windowMs: number): Phase<UnfoldPhaseName>[] {
  return fitPhases<UnfoldPhaseName>(
    [
      { name: 'write', ms: WRITE_NOMINAL_MS, stretch: true },
      { name: 'charge', ms: CHARGE_MS },
    ],
    windowMs,
  );
}

/**
 * Sub-tracks of the write phase, as fractions of it. The last rune / stud appears at
 * STRUCTURE_DONE of the write phase; the rest of the write phase lets its pop settle, then the
 * fixed charge pulse runs to the end of the window.
 */
const STRUCTURE_DONE = 0.9;
const TRACK = {
  outer: [0.0, 0.4],
  mid: [0.08, 0.48],
  inner: [0.28, 0.66],
  figure: [0.46, 0.8],
  runes: [0.56, STRUCTURE_DONE],
  studs: [0.56, STRUCTURE_DONE],
} as const;

/** Rune / stud pop: white and raised a pixel for this long after it appears. */
export const POP_MS = 70;

/** The moment the last element of the structure (ring, tick, figure edge, rune) appears. */
export function structureCompleteAt(windowMs: number): number {
  const [write] = unfoldPhases(windowMs);
  return trackTime(write.start, write.end, TRACK.runes[0], TRACK.runes[1], 1);
}

const RUNES: readonly (readonly string[])[] = [
  ['##.', '#.#', '##.', '#..', '#..'],
  ['#.#', '#.#', '.#.', '.#.', '.#.'],
  ['###', '..#', '.#.', '#..', '###'],
  ['#..', '##.', '#.#', '##.', '#..'],
  ['.#.', '###', '.#.', '#.#', '#.#'],
  ['#.#', '###', '#.#', '..#', '..#'],
  ['#.#', '.#.', '#.#', '.#.', '#.#'],
  ['..#', '.##', '#.#', '.##', '..#'],
];

/** Pen order for a ring written by two pens from the bottom, meeting at the top: 0 bottom … 1 top. */
const twoPens = (g: number): number => {
  const d = Math.abs(wrapAngle(g - TAU / 4));
  return Math.min(d, TAU - d) / Math.PI;
};
/** One pen from the top, going anticlockwise on screen: 0 … 1. */
const onePenReverse = (g: number): number => wrapAngle((3 * TAU) / 4 - g) / TAU;

const roundSym = (v: number): number => (v < 0 ? -Math.floor(-v + 0.5) : Math.floor(v + 0.5));

/** Point on the circle's plane → pixel offset from the centre pixel. */
const onPlane = (spec: CircleSpec, r: number, a: number): [number, number] => [
  roundSym(Math.cos(a) * r * spec.sx),
  roundSym(Math.sin(a) * r * spec.sy),
];

/** Colour of something written `age` ms ago (white when fresh, then hot, then its own level). */
const ageLevel = (age: number, settled: number): number => (age < 40 ? L.white : age < 120 ? Math.max(settled, L.hot) : settled);

export interface UnfoldOptions {
  /** draw with this spin instead of the one at t (collapse hero frame) */
  spin?: number;
  /** charge pulse motes and hold glints (default true) */
  motes?: boolean;
  /** draw the orb seed at the centre during the charge (default true) */
  seed?: boolean;
  /** stepped halo during the charge (default true) */
  halo?: boolean;
}

export const spinAt = (spec: CircleSpec, tMs: number): number => (tMs / 1000) * spec.spin * TAU;

/**
 * The circle at t ms after cast_start, for an unfold window of windowMs. For t >= windowMs it
 * holds the finished, charged circle (waiting for a late `hit`).
 */
export function drawCircleUnfold(
  target: PixelTarget,
  cx: number,
  cy: number,
  spec: CircleSpec,
  ramp: Ramp,
  t: number,
  windowMs: number,
  seed: number,
  opts: UnfoldOptions = {},
): void {
  if (t < 0) return;
  const [write, charge] = unfoldPhases(windowMs);
  const W0 = write.start;
  const W1 = write.end;
  const spin = opts.spin ?? spinAt(spec, t);
  const charging = t >= charge.start;
  const chargeU = charging ? seg(t, charge.start, charge.end) : 0;
  const boost = charging ? 1 : 0;
  const ox = Math.floor(cx);
  const oy = Math.floor(cy);
  const R = spec.radius;
  const R2 = R - spec.midGap;
  const Ri = Math.round(R * spec.innerFrac);
  const Rr = (R2 + Ri) / 2;
  const put = (x: number, y: number, level: number) => target.put(ox + x, oy + y, at(ramp, level));

  // stepped halo (charge and hold): solid dim ring just outside, checkered dark ring beyond
  if (charging && opts.halo !== false) {
    const haloIn = ellipsePixels(R + 1, spec.sx === 1 ? 1 : (R * spec.sx + 1) / (R + 1), spec.sy);
    for (const p of haloIn) put(p.x, p.y, L.dim);
    if (chargeU > 0.35) {
      const haloOut = ellipsePixels(R + 2, spec.sx === 1 ? 1 : (R * spec.sx + 2) / (R + 2), spec.sy);
      for (const p of haloOut) if (checker(ox + p.x, oy + p.y)) put(p.x, p.y, L.dark);
    }
  }

  // rings, written on
  const writtenRing = (radius: number, tr: readonly [number, number], order: (g: number) => number, settled: number) => {
    const p0 = trackTime(W0, W1, tr[0], tr[1], 0);
    if (t < p0) return;
    for (const p of ellipsePixels(radius, spec.sx, spec.sy)) {
      const pass = trackTime(W0, W1, tr[0], tr[1], order(p.g));
      if (t < pass) continue;
      put(p.x, p.y, ageLevel(t - pass, settled + boost));
    }
  };
  writtenRing(R, TRACK.outer, twoPens, L.bright);
  writtenRing(R2, TRACK.mid, twoPens, L.body);
  writtenRing(Ri, TRACK.inner, onePenReverse, L.bright);

  // pen tips: a small white star riding the leading edge of each ring being written
  const penTips = (radius: number, tr: readonly [number, number], twoWay: boolean) => {
    const a0 = trackTime(W0, W1, tr[0], tr[1], 0);
    const u = track(t, W0, W1, tr[0], tr[1]);
    // from the very first millisecond (the cast_start frame shows the pen) until the ring closes
    if (t < a0 || u >= 1) return;
    const angles = twoWay ? [TAU / 4 + u * Math.PI, TAU / 4 - u * Math.PI] : [(3 * TAU) / 4 - u * TAU];
    for (const a of angles) {
      const [x, y] = onPlane(spec, radius, a);
      sparkle(target, ox + x, oy + y, 1, at(ramp, L.white), at(ramp, L.hot), at(ramp, L.hot));
    }
  };
  penTips(R, TRACK.outer, true);
  penTips(R2, TRACK.mid, true);
  penTips(Ri, TRACK.inner, false);

  // ticks / spokes between the outer and middle rings, appearing as the middle pen passes
  for (let j = 0; j < spec.ticks; j++) {
    const base = ((j + 0.5) * TAU) / spec.ticks;
    const pass = trackTime(W0, W1, TRACK.mid[0], TRACK.mid[1], twoPens(base));
    if (t < pass) continue;
    const a = base + spin;
    const long = j % 2 === 0;
    const settled = (long ? L.body : L.dim) + boost;
    const level = ageLevel(t - pass, settled);
    const [x0, y0] = onPlane(spec, R2 + 1, a);
    const [x1, y1] = onPlane(spec, long ? R - 1 : R2 + 1, a);
    line(target, ox + x0, oy + y0, ox + x1, oy + y1, at(ramp, level));
  }

  // inner figure, ruled edge by edge (turns against the outer features)
  {
    const u = track(t, W0, W1, TRACK.figure[0], TRACK.figure[1]);
    if (u > 0) {
      const fr = Ri - 1;
      const fa = -spin * 1.4;
      const sides = spec.figure === 'hexagram' ? 6 : 4;
      const v = Array.from({ length: sides }, (_, k) => onPlane(spec, fr, fa - TAU / 4 + (k * TAU) / sides));
      // hexagram = two triangles ruled at the same time; square = 4 edges in turn
      const edges: [number, number][] =
        spec.figure === 'hexagram'
          ? [[0, 2], [1, 3], [2, 4], [3, 5], [4, 0], [5, 1]]
          : [[0, 1], [1, 2], [2, 3], [3, 0]];
      const perStep = spec.figure === 'hexagram' ? 2 : 1;
      const steps = edges.length / perStep;
      edges.forEach(([a, b], e) => {
        const step = Math.floor(e / perStep);
        const eu = clamp01(u * steps - step);
        if (eu <= 0) return;
        const done = eu >= 1;
        const level = done ? (u >= 1 ? L.body + boost : L.bright) : L.hot;
        line(target, ox + v[a][0], oy + v[a][1], ox + v[b][0], oy + v[b][1], at(ramp, level), eu);
      });
    }
  }

  // runes: light one by one, pop up a pixel in white, settle hot
  if (spec.runes > 0) {
    const n = spec.runes;
    for (let k = 0; k < n; k++) {
      const lit = trackTime(W0, W1, TRACK.runes[0], TRACK.runes[1], n > 1 ? k / (n - 1) : 1);
      if (t < lit) continue;
      const age = t - lit;
      const a = -TAU / 4 + ((k + 0.5) * TAU) / n + spin;
      const [x, y] = onPlane(spec, Rr, a);
      const lift = age < POP_MS ? 1 : 0;
      const level = age < 35 ? L.white : L.hot;
      stamp(target, ox + x - 1, oy + y - 2 - lift, RUNES[k % RUNES.length], { '#': at(ramp, level) });
    }
  }

  // studs riding the outer ring (gate look)
  if (spec.studs > 0) {
    for (let k = 0; k < spec.studs; k++) {
      const lit = trackTime(W0, W1, TRACK.studs[0], TRACK.studs[1], spec.studs > 1 ? k / (spec.studs - 1) : 1);
      if (t < lit) continue;
      const age = t - lit;
      const a = (k * TAU) / spec.studs + spin;
      const [x, y] = onPlane(spec, R, a);
      const c = at(ramp, age < 35 ? L.white : L.hot);
      target.put(ox + x, oy + y, c);
      target.put(ox + x - 1, oy + y, c);
      target.put(ox + x + 1, oy + y, c);
      target.put(ox + x, oy + y - 1, c);
      target.put(ox + x, oy + y + 1, c);
    }
  }

  if (!charging) return;

  // charge: motes rushing into the centre (cyclic, so a late hit keeps them coming)
  if (opts.motes !== false) {
    const period = 150;
    const life = 120;
    const count = 8;
    const since = t - charge.start;
    for (let i = 0; i < count; i++) {
      const off = (i * period) / count;
      if (since < off) continue;
      const cycle = Math.floor((since - off) / period);
      const age = since - off - cycle * period;
      if (age >= life) continue;
      const q = age / life;
      const ang = rand01(seed, 11, i, cycle) * TAU;
      const r0 = R * (1.15 + 0.4 * rand01(seed, 12, i, cycle));
      const r = r0 + (Ri * 0.45 - r0) * inQuad(q);
      const hx = roundSym(Math.cos(ang) * r * spec.sx);
      const hy = roundSym(Math.sin(ang) * r * spec.sy);
      const tx = roundSym(Math.cos(ang) * (r + 2.5) * spec.sx);
      const ty = roundSym(Math.sin(ang) * (r + 2.5) * spec.sy);
      line(target, ox + tx, oy + ty, ox + hx, oy + hy, (u: number) => at(ramp, u > 0.6 ? L.white : L.bright));
    }
    // hold: every other frame a glint runs along the outer ring
    if (t >= windowMs) {
      const beat = Math.floor(t / 33);
      if (rand01(seed, 13, beat) < 0.6) {
        const ring = ellipsePixels(R, spec.sx, spec.sy);
        const p = ring[Math.floor(rand01(seed, 14, beat) * ring.length)];
        sparkle(target, ox + p.x, oy + p.y, 1, at(ramp, L.white), at(ramp, L.hot), at(ramp, L.hot));
      }
    }
  }

  // the orb seed at the centre: grows through the charge, white at the end
  if (opts.seed !== false) {
    const hold = t >= windowMs;
    const r = hold ? 2.2 + 0.5 * Math.sign(Math.sin((t - windowMs) / 45)) : 1 + 1.5 * chargeU;
    disc(target, ox + 0.5, oy + 0.5, r + 1, at(ramp, L.bright));
    disc(target, ox + 0.5, oy + 0.5, r, at(ramp, chargeU > 0.6 || hold ? L.white : L.hot));
  }
}

/** Radius of the orb while it is being born out of the collapsing circle. */
export function collapseOrbRadius(u: number, orbRadius: number): number {
  const g = clamp01(u / 0.8);
  // outBack-style overshoot, but never below the seed size
  const s = 1.9;
  const x = g - 1;
  const e = 1 + (s + 1) * x * x * x + s * x * x;
  return Math.max(2.2, 2.2 + (orbRadius - 2.2) * e);
}

/** Fraction of the release spent on the white hero frame of the whole circle. */
export const HERO_FRACTION = 0.22;

/**
 * Collapse into the orb. u: 0..1 through the release. spin0: the circle's spin at release.
 * The caller draws the orb on top (same centre).
 */
export function drawCircleCollapse(
  target: PixelTarget,
  cx: number,
  cy: number,
  spec: CircleSpec,
  ramp: Ramp,
  u: number,
  spin0: number,
  orbRadius: number,
  seed: number,
  windowMs: number,
): void {
  if (u < 0 || u >= 1) return;
  const ox = Math.floor(cx);
  const oy = Math.floor(cy);
  const white = at(ramp, L.white);
  if (u < HERO_FRACTION) {
    // hero frame: the finished circle, all white
    drawCircleUnfold(recoloured(target, () => white), cx, cy, spec, ramp, windowMs + 1, windowMs, seed, {
      spin: spin0,
      motes: false,
      seed: false,
      halo: false,
    });
    return;
  }
  const k = seg(u, HERO_FRACTION, 1);
  const s = 1 - inQuad(k);
  const spin = spin0 + k * Math.PI * 0.9;
  const orbR = collapseOrbRadius(u, orbRadius);
  const R = spec.radius;
  const R2 = R - spec.midGap;
  const Ri = Math.round(R * spec.innerFrac);
  const Rr = (R2 + Ri) / 2;
  const q = (r: number) => Math.round(r * 2) / 2; // quantise for the curve cache
  const rings: [number, number][] = [
    [R, k < 0.45 ? L.hot : L.white],
    [R2, L.bright],
    [Ri, k < 0.3 ? L.hot : L.white],
  ];
  for (const [r0, level] of rings) {
    const r = q(r0 * s);
    if (r < orbR + 1.5) continue;
    for (const p of ellipsePixels(r, spec.sx, spec.sy)) target.put(ox + p.x, oy + p.y, at(ramp, level));
  }
  // the runes (or studs) spiral in as bright dots
  const n = spec.runes > 0 ? spec.runes : spec.studs;
  const rr = spec.runes > 0 ? Rr : R;
  for (let i = 0; i < n; i++) {
    const a = -TAU / 4 + ((i + 0.5) * TAU) / n + spin;
    const r = rr * s;
    if (r < orbR + 1) continue;
    const [x, y] = onPlane(spec, r, a);
    target.put(ox + x, oy + y, white);
    target.put(ox + x + 1, oy + y, at(ramp, L.hot));
    target.put(ox + x, oy + y + 1, at(ramp, L.hot));
  }
}

/**
 * Fizzle: the cast was interrupted or the release never came. The circle as it was, eaten away by
 * a noise threshold and stepping darker (u: 0..1).
 */
export function drawCircleFizzle(
  target: PixelTarget,
  cx: number,
  cy: number,
  spec: CircleSpec,
  ramp: Ramp,
  tAtStop: number,
  windowMs: number,
  u: number,
  seed: number,
): void {
  if (u < 0 || u >= 1) return;
  const eaten = masked(target, (x, y) => noise2(x * 0.45, y * 0.45, seed + 7) >= u * 1.15 - 0.1);
  const darker = recoloured(eaten, (c) => {
    const i = ramp.indexOf(c);
    return i < 0 ? c : ramp[Math.max(1, i - 1 - Math.floor(u * 2))];
  });
  drawCircleUnfold(darker, cx, cy, spec, ramp, tAtStop, windowMs, seed, { motes: false, seed: false });
}
