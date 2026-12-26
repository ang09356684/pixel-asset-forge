/**
 * lich: an inverted pentagram ruled in blood, one stroke after another, that starts to drip; a skull rises in its middle
 * and flies off, crowned like the lich, its jaw snapping, a ribbon of blood winding behind it. It lands as a splash of blood and flying bones.
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS } from '../../color';
import { TAU, clamp01, inQuad, outCubic, seg } from '../../ease';
import { disc, ellipsePixels, line, sparkle } from '../../raster';
import { rand01, randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { HERO_FRACTION } from '../magicCircle';
import { burst, crumbling, facing, flat, glyph, inked, palette, trailPoint, whiteSmear } from './brush';

const BLOOD_IMPACT_MS = 420;
const JAW_MS = 60;
const BONE = RAMPS.bone;
const GOLD = RAMPS.brass;

// a–g: bone levels, digits: blood levels, x y z: the gold of the lich's crown (looking left)
const SKULL_SHUT = [
  '..x...x...x..',
  '..xx.xxy.yy..',
  '..xxxxyyyyz..',
  '..zz4zzz4zz..',
  '.fggggggfffe.',
  '.fgggggffffe.',
  'ffggggfffffee',
  'faaagfaaaffee',
  'fa5agfa5affee',
  'faaafaaaaffed',
  '.ffaafffeeed.',
  '..fffffffed..',
  '..fafafafed..',
  '..fefefeed...',
  '...eeeeed....',
];
const SKULL_OPEN = [
  '..x...x...x..',
  '..xx.xxy.yy..',
  '..xxxxyyyyz..',
  '..zz4zzz4zz..',
  '.fggggggfffe.',
  'ffggggfffffee',
  'faaagfaaaffee',
  'fa5agfa5affee',
  'faaafaaaaffed',
  '.ffaafffeeed.',
  '..fafafafeed.',
  '..11111aaed..',
  '..11111aaed..',
  '..fafafaed...',
  '...eeeeed....',
];
const BONES: readonly (readonly string[])[] = [
  ['ff...ff', '.fggge.', 'fe...ee'],
  ['ff....', 'fgf...', '.fgf..', '..fgfe', '...fee', '....e.'],
  ['f.f', 'fgf', '.g.', '.g.', '.f.', 'fee', 'e.e'],
  ['....ff', '...fgf', '..fgf.', 'efgf..', 'eef...', '.e....'],
];

/** The star's five points, one of them straight down, in the order the pen visits them. */
const starPoint = (s: CastSite, r: number, k: number, turn: number): Point => {
  const a = TAU / 4 + (k * 2 * TAU) / 5 + turn;
  return { x: s.x + Math.round(Math.cos(a) * r), y: s.y + Math.round(Math.sin(a) * r) };
};

interface Drawn {
  ring: number;
  star: number;
  candles: number;
}

function sigil(target: PixelTarget, s: CastSite, R: number, d: Drawn, turn: number, hot: number, motionMs: number): void {
  const beat = Math.floor(motionMs / 70);
  inked(target, at(s.ramp, L.shadow), (t) => {
    if (d.ring > 0) {
      for (const p of ellipsePixels(R)) {
        // the ring is written from the bottom, clockwise
        const order = ((p.g - TAU / 4 + TAU) % TAU) / TAU;
        if (order <= d.ring) t.put(s.x + p.x, s.y + p.y, at(s.ramp, L.body + hot));
      }
    }
    for (let k = 0; k < 5; k++) {
      const u = clamp01(d.star * 5 - k);
      if (u <= 0) break;
      const [a, b] = [starPoint(s, R, k, turn), starPoint(s, R, k + 1, turn)];
      line(t, a.x, a.y, b.x, b.y, at(s.ramp, L.bright + hot), u);
      if (u < 1) {
        const e = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
        sparkle(t, Math.round(e.x), Math.round(e.y), 1, at(s.ramp, L.white), at(s.ramp, L.hot), at(s.ramp, L.hot));
      }
    }
    // a flame on every point of the star
    for (let k = 0; k < 5; k++) {
      if (d.candles * 5 - k <= 0) continue;
      const p = starPoint(s, R, k, turn);
      const tall = rand01(s.seed, 15, k, beat) < 0.5 ? 1 : 0;
      t.put(p.x - 1, p.y, at(s.ramp, L.hot));
      t.put(p.x, p.y, at(s.ramp, L.white));
      t.put(p.x + 1, p.y, at(s.ramp, L.hot));
      t.put(p.x, p.y - 1, at(s.ramp, L.white));
      if (tall) t.put(p.x, p.y - 2, at(s.ramp, L.hot));
    }
  });
}

/** Blood running down from the lower half of the ring: `u` 0..1 of the way. */
function drips(target: PixelTarget, s: CastSite, R: number, u: number): void {
  if (u <= 0) return;
  for (const [i, x] of [-0.72, -0.34, 0.45, 0.8].entries()) {
    const px = s.x + Math.round(x * R);
    const y0 = s.y + Math.round(Math.sqrt(1 - x * x) * R);
    const n = Math.round(randRange(2, 5, s.seed, 16, i) * u);
    for (let k = 1; k <= n; k++) target.put(px, y0 + k, at(s.ramp, k === n ? L.bright : L.body));
  }
}

function skull(target: PixelTarget, s: CastSite, p: Point, t: number, size: number): void {
  const b = facing(target, p.x, s.dir);
  const open = Math.floor(t / JAW_MS) % 2 === 1;
  const colours = { ...palette(s.ramp, BONE), x: at(GOLD, L.hot), y: at(GOLD, L.bright), z: at(GOLD, L.body) };
  inked(b, at(BONE, L.shadow), (k) => glyph(k, p.x, p.y - Math.round(size), open ? SKULL_OPEN : SKULL_SHUT, colours, size));
}

/** A ribbon of blood winding behind the skull like a snake, thinning out. */
function ribbon(target: PixelTarget, s: CastSite, p: Point, t: number, length: number): void {
  inked(facing(target, p.x, s.dir), at(s.ramp, L.shadow), (b) => {
    for (let d = length; d >= 3; d -= 0.5) {
      const u = d / 30;
      const wave = Math.sin(d * 0.4 - t / 24);
      disc(b, p.x + 0.5 + d, p.y + 1.5 + wave * (2 + 3.2 * u), 2.4 - 1.7 * u, at(s.ramp, (wave > 0.3 ? L.body : wave > -0.4 ? L.bright : L.hot) - (u > 0.7 ? 1 : 0)));
    }
  });
}

export const pentagram: CastLook = {
  name: 'pentagram',
  impactMs: BLOOD_IMPACT_MS,
  otherRamps: [BONE, GOLD],

  unfold(target, s, t, motionMs, charge) {
    const w = (a: number, b: number) => writing(s.windowMs, t, a, b);
    const c = charge ? charging(s.windowMs, t) : 0;
    drips(target, s, s.radius, charge ? w(0.55, 1) : 0);
    sigil(target, s, s.radius, { ring: Math.max(0.03, w(0, 0.4)), star: w(0.16, 0.74), candles: w(0.7, FIGURE_DONE) }, 0, c > 0 ? 1 : 0, motionMs);
    if (c > 0) skull(target, s, s, 0, 0.45 + 0.25 * c);
  },

  release(target, s, u, motionMs) {
    if (u < HERO_FRACTION) {
      sigil(flat(target, at(s.ramp, L.white)), s, s.radius, { ring: 1, star: 1, candles: 1 }, 0, 1, motionMs);
      return;
    }
    const k = seg(u, HERO_FRACTION, 1);
    if (k < 0.7) sigil(target, s, Math.max(6, s.radius * (1 - inQuad(k))), { ring: 1, star: 1, candles: 0 }, k * 1.6, 1, motionMs);
    ribbon(target, s, s, u * 96, 12 * k);
    skull(target, s, s, 0, 0.7 + 0.3 * k);
  },

  flight(target, s, f, tf) {
    // drops of blood fall out of the ribbon
    for (let k = Math.max(0, Math.floor((tf - 200) / 26)); k * 26 <= tf; k++) {
      const age = tf - k * 26;
      if (age >= 200) continue;
      const p = trailPoint(f, k * 26, 0)!;
      const y = p.y + randRange(1, 6, s.seed, 22, k) + 0.0005 * age * age;
      const x = p.x - s.dir * randRange(4, 9, s.seed, 21, k);
      target.put(x, y, at(s.ramp, L.bright));
      target.put(x, y - 1, at(s.ramp, L.body));
    }
    const p = trailPoint(f, tf, 0)!;
    ribbon(target, s, p, tf, Math.min(30, 12 + tf * 0.3));
    skull(target, s, p, tf, 1);
  },

  missile(target, s, p, tf) {
    skull(target, s, p, tf, 1);
  },

  impact(target, s, p, velocity, t) {
    const X = p.x + 0.5;
    const Y = p.y + 0.5;
    // the splash: a wide, flat spatter with long uneven fingers that shrinks back into drops
    if (t < 190) {
      const u = outCubic(clamp01(t / 70));
      const fingers = Array.from({ length: 9 }, (_, i) => {
        const a = ((i + 0.25) / 9) * TAU + randRange(-0.15, 0.15, s.seed, 61, i);
        const long = randRange(15, 22, s.seed, 62, i) * (0.25 + 0.75 * Math.abs(Math.cos(a)));
        return { a, r: (4 + (long - 4) * u) * (1 - 0.35 * seg(t, 100, 190)) };
      });
      const b = crumbling(target, seg(t, 105, 190), s.seed);
      const cool = t < 110 ? 0 : 1;
      inked(b, at(s.ramp, L.shadow), (k) => burst(k, X, Y, fingers, 3.5, (q) => at(s.ramp, (q < 0.45 ? L.hot : q < 0.8 ? L.bright : L.body) - cool)));
    }
    // thick drops, thrown out and falling
    for (let i = 0; i < 12; i++) {
      const life = randRange(240, BLOOD_IMPACT_MS, s.seed, 63, i);
      if (t >= life) continue;
      const a = randRange(-Math.PI, 0.35, s.seed, 64, i);
      const v = randRange(0.04, 0.085, s.seed, 65, i);
      const x = X + Math.cos(a) * (5 + v * t);
      const y = Y + Math.sin(a) * (5 + v * t) + 0.0003 * t * t;
      disc(target, x, y, i % 3 === 0 && t < life * 0.7 ? 1.3 : 0.6, at(s.ramp, t < life * 0.5 ? L.bright : L.body));
      target.put(x - Math.cos(a) * 1.5, y - Math.sin(a) * 1.5 - 1, at(s.ramp, L.body));
    }
    // bones tumbling out of it, up rather than sideways: the target stands near the edge of the stage
    for (let i = 0; i < 5; i++) {
      const life = randRange(330, BLOOD_IMPACT_MS, s.seed, 66, i);
      if (t >= life) continue;
      const a = -TAU / 4 + (i - 2) * 0.45 + randRange(-0.15, 0.15, s.seed, 67, i);
      const v = randRange(0.075, 0.115, s.seed, 68, i);
      const x = Math.round(X + Math.cos(a) * v * t * 0.7);
      const y = Math.round(Y + Math.sin(a) * v * t + 0.00028 * t * t);
      const turn = (Math.floor(t / 55) + i) % BONES.length;
      inked(crumbling(target, seg(t, life - 90, life) * 0.9, s.seed + i), at(BONE, L.shadow), (b) => glyph(b, x, y, BONES[turn], palette(s.ramp, BONE)));
    }
    if (t < 30) whiteSmear(target, s.ramp, p, velocity, 5, (b, q) => skull(b, s, q, 0, 1));
  },
};
